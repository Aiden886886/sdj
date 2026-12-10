import * as THREE from 'three';
import { CONFIG } from './config.js';
import { shared, mulberry32 } from './utils.js';
import { snowflakeTexture } from './textures.js';

// 雪在一个固定的长方体空间里循环下落，位置全部在顶点着色器里计算（CPU 零开销）
const BOX_MIN = new THREE.Vector3(-24, -5, -20);
const BOX_SIZE = new THREE.Vector3(48, 16, 32);

const VERT = /* glsl */ `
  uniform float uTime, uScale, uFall, uWind, uSizeMul;
  uniform vec3 uBoxMin, uBoxSize;
  attribute float aSeed, aSize;
  varying float vAlpha;
  varying float vSoft;
  varying float vRot;

  void main() {
    vec3 p = position;
    float sp = 0.65 + fract(aSeed * 7.13) * 0.7;
    p.y = uBoxMin.y + mod(p.y - uBoxMin.y - uTime * uFall * sp, uBoxSize.y);
    float sway = sin(uTime * (0.5 + fract(aSeed * 3.7)) + aSeed * 40.0) * (0.25 + fract(aSeed * 11.3) * 0.5);
    p.x = uBoxMin.x + mod(p.x - uBoxMin.x + uTime * uWind * sp + sway, uBoxSize.x);
    p.z += cos(uTime * 0.5 + aSeed * 17.0) * 0.3;

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float d = max(-mv.z, 0.001);
    gl_PointSize = clamp(aSize * uSizeMul * uScale / d, 1.0, 140.0);

    float yy = (p.y - uBoxMin.y) / uBoxSize.y;
    vAlpha = smoothstep(0.0, 0.07, yy) * smoothstep(1.0, 0.88, yy) * smoothstep(60.0, 22.0, d);
    vSoft = smoothstep(16.0, 5.0, d);          // 越近越虚（景深感）
    vRot = aSeed * 6.2831 + uTime * (fract(aSeed * 5.1) - 0.5) * 0.7;
  }
`;

const FRAG_DOT = /* glsl */ `
  uniform float uOpacity;
  varying float vAlpha, vSoft, vRot;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    if (d > 1.0) discard;
    float sharp = smoothstep(1.0, 0.55, d);
    float soft = pow(1.0 - d, 2.0);
    float a = mix(sharp, soft, vSoft);
    vec3 col = vec3(0.86, 0.93, 1.0) * a * vAlpha * uOpacity * mix(1.0, 0.7, vSoft);
    gl_FragColor = vec4(col, 1.0);
  }
`;

const FRAG_FLAKE = /* glsl */ `
  uniform sampler2D map;
  uniform float uOpacity;
  varying float vAlpha, vSoft, vRot;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float cs = cos(vRot), sn = sin(vRot);
    c = mat2(cs, -sn, sn, cs) * c + 0.5;
    vec4 t = texture2D(map, c);
    vec3 col = vec3(0.82, 0.91, 1.0) * t.a * vAlpha * uOpacity * mix(1.0, 0.75, vSoft);
    gl_FragColor = vec4(col, 1.0);
  }
`;

function makePoints(count, sizeMin, sizeMax, seed, frag, extraUniforms, opacity) {
  const rand = mulberry32(seed);
  const pos = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const sizes = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = BOX_MIN.x + rand() * BOX_SIZE.x;
    pos[i * 3 + 1] = BOX_MIN.y + rand() * BOX_SIZE.y;
    pos[i * 3 + 2] = BOX_MIN.z + rand() * BOX_SIZE.z;
    seeds[i] = rand();
    sizes[i] = sizeMin + Math.pow(rand(), 2.2) * (sizeMax - sizeMin);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: shared.uTime,
      uScale: shared.uScale,
      uFall: { value: CONFIG.snow.fall },
      uWind: { value: CONFIG.snow.wind },
      uSizeMul: { value: 1 },
      uOpacity: { value: opacity },
      uBoxMin: { value: BOX_MIN },
      uBoxSize: { value: BOX_SIZE },
      ...extraUniforms,
    },
    vertexShader: VERT,
    fragmentShader: frag,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 10;
  return pts;
}

export function createSnow() {
  const group = new THREE.Group();
  const dots = makePoints(CONFIG.snow.dots, 0.022, 0.075, 11, FRAG_DOT, {}, 1.05);
  const flakes = makePoints(
    CONFIG.snow.flakes, 0.16, 0.5, 23, FRAG_FLAKE, { map: { value: snowflakeTexture(128) } }, 0.9
  );
  group.add(dots, flakes);
  return group;
}
