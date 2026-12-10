import * as THREE from 'three';
import { shared } from './utils.js';

// 一个自带"辉光 + 十字星芒 + 闪烁"的 Points 材质。
// 属性：position / aColor(vec3) / aSize(世界直径) / aPhase(0~1 随机相位)
const VERT = /* glsl */ `
  uniform float uTime, uScale, uTwinkle, uSizeMul, uRiseH, uMaxPx;
  attribute vec3 aColor;
  attribute float aSize, aPhase;
  varying vec3 vColor;
  varying float vTw;

  void main() {
    vec3 p = position;
    float fadeY = 1.0;
    #ifdef RISE
      float sp = 0.10 + fract(aPhase * 5.7) * 0.22;
      p.y = mod(position.y + uTime * sp, uRiseH);
      p.x += sin(uTime * 0.6 + aPhase * 40.0) * 0.18;
      p.z += cos(uTime * 0.5 + aPhase * 31.0) * 0.18;
      fadeY = smoothstep(0.0, 0.6, p.y) * smoothstep(uRiseH, uRiseH - 1.2, p.y);
    #endif
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;

    float tw = 0.55 + 0.45 * sin(uTime * (1.1 + fract(aPhase * 3.1) * 2.6) + aPhase * 6.2831);
    tw = mix(1.0, tw, uTwinkle);
    vTw = tw * fadeY;
    vColor = aColor;
    gl_PointSize = clamp(aSize * uSizeMul * uScale / max(-mv.z, 0.001), 1.5, uMaxPx);
  }
`;

const FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vTw;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float d = length(p) * 2.0;
    if (d > 1.0) discard;
    float halo = exp(-d * d * 5.5);
    float core = smoothstep(0.30, 0.0, d);
    float rays = (exp(-abs(p.x) * 46.0) * smoothstep(0.5, 0.0, abs(p.y))
                + exp(-abs(p.y) * 46.0) * smoothstep(0.5, 0.0, abs(p.x))) * 0.42;
    vec3 col = vColor * (halo * 0.55 + rays * 0.8) + vec3(1.0, 0.95, 0.85) * core * 0.75;
    gl_FragColor = vec4(col * vTw, 1.0);
  }
`;

export function createSparkleMaterial({
  twinkle = 1,
  sizeMul = 1,
  rise = false,
  riseHeight = 9,
  maxPx = 96,
} = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: shared.uTime,
      uScale: shared.uScale,
      uTwinkle: { value: twinkle },
      uSizeMul: { value: sizeMul },
      uRiseH: { value: riseHeight },
      uMaxPx: { value: maxPx },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    defines: rise ? { RISE: 1 } : {},
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

// 用数组快速创建 Points
export function createSparkles(material, positions, colors, sizes, phases) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  const pts = new THREE.Points(geo, material);
  pts.frustumCulled = false;
  return pts;
}
