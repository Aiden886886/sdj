import * as THREE from 'three';

// 所有 Points 着色器共享的 uniform
export const shared = {
  uTime: { value: 0 },
  uScale: { value: 800 }, // = 画布像素高度 / tan(fov/2)，用于点大小透视衰减
};

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// 可复现的随机数，保证每次刷新画面一致
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 2D 值噪声 + fbm（雪堆地形用）
export function makeNoise(seed = 7) {
  const rand = mulberry32(seed);
  const vals = new Float32Array(256);
  const perm = new Uint8Array(512);
  for (let i = 0; i < 256; i++) { vals[i] = rand(); perm[i] = i; }
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const t = perm[i]; perm[i] = perm[j]; perm[j] = t;
  }
  for (let i = 0; i < 256; i++) perm[i + 256] = perm[i];
  const g = (i, j) => vals[perm[(perm[i & 255] + j) & 255]];
  const fade = (t) => t * t * (3 - 2 * t);
  function noise2(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = fade(x - xi), yf = fade(y - yi);
    const a = g(xi, yi), b = g(xi + 1, yi), c = g(xi, yi + 1), d = g(xi + 1, yi + 1);
    return lerp(lerp(a, b, xf), lerp(c, d, xf), yf);
  }
  function fbm(x, y, oct = 4) {
    let amp = 0.5, f = 1, sum = 0, norm = 0;
    for (let i = 0; i < oct; i++) {
      sum += noise2(x * f, y * f) * amp;
      norm += amp; amp *= 0.5; f *= 2.03;
    }
    return sum / norm;
  }
  return { noise2, fbm };
}

// 取屏幕 NDC 坐标射线与 z=const 平面的交点
const _v = new THREE.Vector3();
export function worldAtDepth(camera, ndcX, ndcY, z, out = new THREE.Vector3()) {
  _v.set(ndcX, ndcY, 0.5).unproject(camera);
  _v.sub(camera.position).normalize();
  const t = (z - camera.position.z) / _v.z;
  return out.copy(camera.position).addScaledVector(_v, t);
}
