import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { CONFIG } from './config.js';
import { shared, mulberry32, makeNoise, lerp, smoothstep, clamp } from './utils.js';
import { glowTexture } from './textures.js';
import { createSparkleMaterial, createSparkles } from './sparkle-material.js';
import { createForest, createFarLand, createHills, farShoreZ } from './forest.js';
import { createCabin } from './cabin.js';

const UP = new THREE.Vector3(0, 1, 0);

// =====================================================================
//  天空：按"视线方向的仰角"着色，所以冰面倒影里的天空也是对的
// =====================================================================
export function createSky() {
  const col = (hex) => new THREE.Color(hex);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTop: { value: col('#010512') },
      uMid: { value: col('#05206f') },
      uLow: { value: col('#0b34ab') },
      uHorizon: { value: col('#2260d0') },
      uGlowR: { value: col('#c040c8') },
      uGlowL: { value: col('#1e7bff') },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop, uMid, uLow, uHorizon, uGlowR, uGlowL;
      varying vec3 vDir;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        vec3 d = normalize(vDir);
        float e = d.y;
        vec3 c = mix(uHorizon, uLow, smoothstep(0.0, 0.16, e));
        c = mix(c, uMid, smoothstep(0.12, 0.34, e));
        c = mix(c, uTop, smoothstep(0.30, 0.62, e));
        // 地平线两侧的彩色光晕：右侧偏粉紫，左侧偏蓝
        float hz = exp(-abs(e) * 7.0);
        c += uGlowR * hz * smoothstep(0.1, 0.7, d.x) * 0.1;
        c += uGlowL * hz * smoothstep(0.1, -0.6, d.x) * 0.25;
        // 地平线以下（倒影用）压暗
        c *= mix(1.0, 0.35, smoothstep(0.0, -0.3, e));
        // 抖动，避免暗部色带
        c += (hash(gl_FragCoord.xy) - 0.5) * 0.004;
        gl_FragColor = vec4(c, 1.0);
      }`,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 20), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -100;
  return mesh; // main.js 里每帧让它跟随相机
}

// =====================================================================
//  星空
// =====================================================================
export function createStars() {
  const rand = mulberry32(77);
  const N = 520;
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
  const size = new Float32Array(N), ph = new Float32Array(N);
  const c = new THREE.Color();
  const tints = ['#ffffff', '#cfe0ff', '#ffeccf', '#bfd4ff'];
  for (let i = 0; i < N; i++) {
    // 只铺在镜头前方的半球上，仰角 3°~60°
    const az = (rand() - 0.5) * Math.PI * 1.1;
    const el = (3 + Math.pow(rand(), 0.8) * 57) * (Math.PI / 180);
    const R = 220;
    pos[i * 3] = Math.sin(az) * Math.cos(el) * R;
    pos[i * 3 + 1] = Math.sin(el) * R;
    pos[i * 3 + 2] = -Math.cos(az) * Math.cos(el) * R;
    c.set(tints[Math.floor(rand() * tints.length)]);
    const b = 0.5 + rand() * 0.9;
    col[i * 3] = c.r * b; col[i * 3 + 1] = c.g * b; col[i * 3 + 2] = c.b * b;
    size[i] = 0.9 + Math.pow(rand(), 3) * 3.2;
    ph[i] = rand();
  }
  const pts = createSparkles(createSparkleMaterial({ twinkle: 1, maxPx: 22 }), pos, col, size, ph);
  pts.renderOrder = -50;
  return pts;
}

// =====================================================================
//  冰面（带倒影的 Reflector）
// =====================================================================
const ICE_SHADER = {
  name: 'IceShader',
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    uTime: shared.uTime,
    uBase: { value: new THREE.Color('#010618') },
    uTint: { value: new THREE.Color('#6f9cff') },
    uStrength: { value: 0.75 },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec3 vWorld;
    void main() {
      vUv = textureMatrix * vec4(position, 1.0);
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorld = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    uniform float uTime, uStrength;
    uniform vec3 uBase, uTint;
    varying vec4 vUv;
    varying vec3 vWorld;

    float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
    float vnoise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
    }

    void main() {
      vec2 uv = vUv.xy / vUv.w;

      // 冰面轻微起伏：横向拉伸的噪声扰动倒影
      float n = vnoise(vec2(vWorld.x * 0.8, vWorld.z * 3.2) + uTime * 0.03);
      float n2 = vnoise(vec2(vWorld.x * 2.6, vWorld.z * 9.0) - uTime * 0.02);
      uv.x += (n - 0.5) * 0.012 + (n2 - 0.5) * 0.004;

      // 竖向模糊：像磨砂冰面一样把倒影沿竖直方向拉开
      float dist = length(cameraPosition - vWorld);
      float blur = 0.003 + 0.0016 * clamp(dist * 0.06, 0.0, 2.0);
      vec3 acc = vec3(0.0);
      float wsum = 0.0;
      for (int i = -4; i <= 4; i++) {
        float w = exp(-float(i * i) * 0.12);
        acc += texture2D(tDiffuse, uv + vec2(0.0, float(i) * blur)).rgb * w;
        wsum += w;
      }
      vec3 refl = acc / wsum;

      // 菲涅尔：越贴近视线越像镜子
      vec3 V = normalize(cameraPosition - vWorld);
      float fres = pow(1.0 - clamp(V.y, 0.0, 1.0), 2.2);
      float k = mix(0.35, 1.0, fres) * uStrength;

      // 底色：深蓝，远处略亮；冰裂纹般的细微高光
      float far = smoothstep(2.0, 40.0, -vWorld.z);
      vec3 base = mix(uBase, uBase * 3.0 + vec3(0.0, 0.01, 0.05), far);
      float sparkle = pow(vnoise(vWorld.xz * 14.0 + 3.0), 14.0) * 0.5;

      vec3 col = base + refl * uTint * k + sparkle * uTint * 0.4;
      // 极远处与天际融合
      col = mix(col, vec3(0.05, 0.12, 0.38), smoothstep(45.0, 140.0, -vWorld.z) * 0.8);
      gl_FragColor = vec4(col, 1.0);
    }`,
};

export function createIce(width, height) {
  const geo = new THREE.PlaneGeometry(400, 400);
  const ice = new Reflector(geo, {
    textureWidth: width,
    textureHeight: height,
    clipBias: 0.003,
    multisample: 0,
    shader: ICE_SHADER,
  });
  ice.rotation.x = -Math.PI / 2;
  ice.position.y = CONFIG.floorY;
  ice.position.z = -150;
  ice.renderOrder = 1;
  return ice;
}

// =====================================================================
//  雪地、远岸、山脊、松林、木屋 —— 全部放进一个 group，跟随树一起平移
//  本地坐标系：树在 x=0，y=0 是冰面高度
// =====================================================================
function bankHeightFn(noise) {
  return (x, z) => {
    // 距离树越近越平坦，远处才起伏
    const nearTree = 1 - smoothstep(4.5, 11, Math.hypot(x, z * 0.8));
    const shore = x + (noise.fbm(x * 0.12 + 5, z * 0.12) - 0.5) * 8 + (z > 0 ? -z * 0.2 : 0);
    const mask = smoothstep(-9.5, -2.5, shore);
    const bumps = (noise.fbm(x * 0.28, z * 0.28) - 0.5) * 1.1 * (1 - nearTree * 0.88);
    return mask * (0.28 + bumps) - (1 - mask) * 0.45;
  };
}

export function createLandscape() {
  const group = new THREE.Group();
  const noise = makeNoise(5);
  const hAt = bankHeightFn(noise);
  const rand = mulberry32(2468);

  // ---- 近处雪地 ----
  const geo = new THREE.PlaneGeometry(70, 46, 210, 138);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + 6;         // 雪地整体向右偏
    const z = p.getZ(i) - 8;
    p.setX(i, x);
    p.setZ(i, z);
    p.setY(i, hAt(x, z));
  }
  geo.computeVertexNormals();
  const snowMat = new THREE.MeshStandardMaterial({
    color: '#56699f',
    roughness: 0.9,
    emissive: new THREE.Color('#0a1644'),
    emissiveIntensity: 0.38,
  });
  group.add(new THREE.Mesh(geo, snowMat));

  // ---- 雪地闪光 ----
  const SP = 700;
  const sp = new Float32Array(SP * 3), sc = new Float32Array(SP * 3), ss = new Float32Array(SP), sph = new Float32Array(SP);
  const tint = new THREE.Color();
  for (let i = 0; i < SP; i++) {
    const x = -4 + rand() * 24, z = -16 + rand() * 24;
    sp[i * 3] = x; sp[i * 3 + 1] = hAt(x, z) + 0.04; sp[i * 3 + 2] = z;
    tint.set(rand() < 0.5 ? '#bcd6ff' : '#ffe6c4');
    const b = 0.4 + rand() * 0.6;
    sc[i * 3] = tint.r * b; sc[i * 3 + 1] = tint.g * b; sc[i * 3 + 2] = tint.b * b;
    ss[i] = 0.035 + rand() * 0.06;
    sph[i] = rand();
  }
  group.add(createSparkles(createSparkleMaterial({ twinkle: 1, maxPx: 16 }), sp, sc, ss, sph));

  // ---- 远岸 + 山脊 + 松林 ----
  group.add(createFarLand(noise));
  group.add(createHills(noise));
  group.add(createForest(hAt, noise));

  // ---- 远处林中的零星灯火 ----
  const glow = glowTexture(64);
  for (let i = 0; i < 6; i++) {
    const x = -70 + rand() * 150;
    const z = farShoreZ(noise, x) - 6 - rand() * 14;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glow, color: '#ffb25a', transparent: true, opacity: 0.55 + rand() * 0.3,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    }));
    s.scale.setScalar(1.6 + rand() * 1.0);
    s.position.set(x, 1.2, z);
    group.add(s);
  }

  // ---- 小木屋 ----
  const cabin = createCabin();
  group.add(cabin.group);
  const cabinZ = -3.4;

  return {
    group,
    heightAt: hAt,
    // 木屋放在树右侧（本地 x），自动贴地
    placeCabin(x) {
      cabin.group.position.set(x, hAt(x, cabinZ) - 0.03, cabinZ);
      cabin.group.rotation.y = -0.42;
      cabin.group.scale.setScalar(1.22);
    },
    update(dt, t) {
      cabin.update(dt, t);
    },
  };
}

// =====================================================================
//  彩色光斑（前景虚化的灯光）、树后光晕
// =====================================================================
export function createBokeh() {
  const group = new THREE.Group();
  const rand = mulberry32(99);
  const tex = glowTexture(128);
  const cols = ['#ff5fd0', '#5fb8ff', '#ffb347', '#9d6bff', '#ffffff'];
  for (let i = 0; i < 16; i++) {
    const mat = new THREE.SpriteMaterial({
      map: tex, color: cols[Math.floor(rand() * cols.length)], transparent: true,
      opacity: 0.07 + rand() * 0.12, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const s = new THREE.Sprite(mat);
    s.position.set(-9 + rand() * 22, -3.6 + rand() * 1.1, 2 + rand() * 6);
    s.scale.setScalar(0.5 + rand() * 1.5);
    group.add(s);
  }
  return group;
}

export function createAura() {
  const mat = new THREE.SpriteMaterial({
    map: glowTexture(256), color: '#ff9a3c', transparent: true, opacity: 0.04,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const s = new THREE.Sprite(mat);
  s.scale.set(11, 14, 1);
  s.position.set(0, 3.2, -2.5);
  return s;
}

// 场景灯光（冷色月光 + 粉紫边缘光 + 半球环境光）
export function createLights() {
  const g = new THREE.Group();
  g.add(new THREE.HemisphereLight('#5f82ff', '#0c1440', 0.5));
  const moon = new THREE.DirectionalLight('#9bbcff', 0.95);
  moon.position.set(-8, 10, 7);
  const rim = new THREE.DirectionalLight('#ff55d6', 0.7);
  rim.position.set(9, 3, -6);
  g.add(moon, rim);
  return g;
}
