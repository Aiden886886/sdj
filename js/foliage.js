import * as THREE from 'three';

// 树和松林共用的枝叶工具：矩阵拼装、松针纹理、"朝上自动积雪"的材质

const UP = new THREE.Vector3(0, 1, 0);
const _side = new THREE.Vector3();
const _nrm = new THREE.Vector3();
const _long = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();

// 用"方向 + 宽/长/厚"组装矩阵（枝条是被压扁的圆锥），写入 out 并返回
export function basisMatrixTo(out, pos, dir, wide, long, thick) {
  _side.crossVectors(dir, UP);
  if (_side.lengthSq() < 1e-6) _side.set(1, 0, 0);
  _side.normalize();
  _nrm.crossVectors(_side, dir).normalize();
  _long.copy(dir).multiplyScalar(long);
  out.makeBasis(_a.copy(_side).multiplyScalar(wide), _long, _b.copy(_nrm).multiplyScalar(thick));
  out.setPosition(pos);
  return out;
}

// 松针纹理：同时当颜色贴图和凹凸贴图
export function foliageTexture(rand) {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#c9c9c9';
  ctx.fillRect(0, 0, s, s);
  ctx.lineCap = 'round';
  for (let i = 0; i < 1100; i++) {
    const x = rand() * s, y = rand() * s, len = 16 + rand() * 46;
    const g = Math.floor(150 + rand() * 105);
    ctx.strokeStyle = `rgb(${g},${g},${g})`;
    ctx.lineWidth = 1 + rand() * 1.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rand() - 0.5) * 7, y + len);
    ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(6, 2);
  t.anisotropy = 4;
  return t;
}

// 枝叶材质：朝上的表面自动变成积雪
export function makeFoliageMaterial(map, tint = 0xffffff, snowAmount = 0.85) {
  const mat = new THREE.MeshStandardMaterial({
    color: tint,
    map,
    bumpMap: map,
    bumpScale: 1.4,
    roughness: 0.88,
    metalness: 0,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSnow = { value: snowAmount };
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform float uSnow;\nvoid main() {')
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        vec3 wn = inverseTransformDirection(normalize(vNormal), viewMatrix);
        float nz = texture2D(map, vMapUv * 3.1).g;
        float snowK = smoothstep(0.46, 0.78, wn.y * 0.95 + (nz - 0.78) * 0.7);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.74, 0.95), snowK * uSnow);`
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
        totalEmissiveRadiance += snowK * vec3(0.02, 0.04, 0.10);`
      );
  };
  return mat;
}
