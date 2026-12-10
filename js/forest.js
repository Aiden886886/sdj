import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, lerp, smoothstep } from './utils.js';
import { basisMatrixTo, foliageTexture, makeFoliageMaterial } from './foliage.js';

// 所有坐标都在 landscape.group 的本地空间里（y=0 即冰面高度）

// 远岸的岸线 z 坐标（x 的函数），用来摆放远岸的树
export function farShoreZ(noise, x) {
  return -36 - 11 * noise.fbm(x * 0.022 + 9, 3.3) - 4 * Math.sin(x * 0.06 + 1.2);
}

// ---------------------------------------------------------------
//  单棵松树的几何（高度≈1）：分层下垂的枝条 + 内芯，合并成一个网格
// ---------------------------------------------------------------
function buildPineGeometry(rand, { tiers, seg, spread, density }) {
  const unit = new THREE.CylinderGeometry(0.32, 1, 1, seg, 1, false);
  unit.translate(0, 0.5, 0);
  const parts = [];
  const m = new THREE.Matrix4();
  const dir = new THREE.Vector3();
  const pos = new THREE.Vector3();

  for (let i = 0; i < tiers; i++) {
    const f = i / (tiers - 1);
    const y = 0.1 + f * 0.84;
    const reach = spread * Math.pow(1 - f * 0.96, 0.92) + 0.02;
    const droop = lerp(0.58, 0.34, f);
    const n = Math.round((6 + 11 * (1 - f)) * density);
    for (let k = 0; k < n; k++) {
      const ang = ((k + (i % 2) * 0.5) / n) * Math.PI * 2 + (rand() - 0.5) * 0.45;
      const L = (reach / Math.cos(droop)) * (0.85 + rand() * 0.3);
      const dd = droop + (rand() - 0.5) * 0.22;
      dir.set(Math.cos(ang) * Math.cos(dd), -Math.sin(dd), Math.sin(ang) * Math.cos(dd));
      pos.set(0, y + (rand() - 0.5) * 0.03, 0);
      const w = 0.17 * L + 0.025;
      parts.push(unit.clone().applyMatrix4(basisMatrixTo(m, pos, dir, w, L, w * 0.42)));
    }
  }
  const core = new THREE.ConeGeometry(spread * 0.55, 0.96, 8, 1, true);
  core.translate(0, 0.5, 0);
  parts.push(core);
  const top = unit.clone().applyMatrix4(new THREE.Matrix4().makeScale(0.05, 0.22, 0.05).setPosition(0, 0.88, 0));
  parts.push(top);
  const geo = mergeGeometries(parts, false);
  parts.forEach((g) => g.dispose());
  return geo;
}

// ---------------------------------------------------------------
//  中景松林（近处能看清枝叶，每棵都不一样）
// ---------------------------------------------------------------
export function createForest(hAt, noise) {
  const group = new THREE.Group();
  const rand = mulberry32(31);
  const tex = foliageTexture(rand);
  const mat = makeFoliageMaterial(tex, 0xffffff, 0.92);

  const variants = [
    buildPineGeometry(rand, { tiers: 10, seg: 5, spread: 0.3, density: 1.0 }),   // 细高
    buildPineGeometry(rand, { tiers: 8, seg: 5, spread: 0.4, density: 1.0 }),    // 宽矮
  ];

  // ---- 选位置：几个树丛 + 沿后排的一行 ----
  const spots = [];
  const tryAdd = (x, z, hMin, hMax) => {
    if (Math.abs(x) < 3.4 && z > -9.5) return;                  // 主树后面留空
    if (x > 4.2 && z > -6.5) return;                            // 木屋前面不种树
    const y = hAt(x, z);
    if (y < -0.04) return;                                      // 不长在冰上
    spots.push({ x, z, y, h: lerp(hMin, hMax, Math.pow(rand(), 0.8)) });
  };
  // 左侧树丛（水边）
  for (let i = 0; i < 70; i++) tryAdd(-9 + rand() * 8, -6.5 - rand() * 11, 3.2, 7.5);
  // 右侧树丛（木屋后面）
  for (let i = 0; i < 120; i++) tryAdd(3.5 + rand() * 22, -6 - rand() * 17, 3.5, 9);
  // 后排
  for (let i = 0; i < 90; i++) tryAdd(-14 + rand() * 46, -20 - rand() * 11, 5, 11);

  const per = variants.map(() => []);
  spots.forEach((s) => per[Math.floor(rand() * variants.length)].push(s));

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const col = new THREE.Color();
  variants.forEach((geo, vi) => {
    const list = per[vi];
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(list.length, 1));
    list.forEach((s, i) => {
      e.set((rand() - 0.5) * 0.08, rand() * Math.PI * 2, (rand() - 0.5) * 0.08);
      q.setFromEuler(e);
      const wide = s.h * (0.46 + rand() * 0.16);
      m.compose(new THREE.Vector3(s.x, s.y - 0.08, s.z), q, new THREE.Vector3(wide, s.h, wide));
      mesh.setMatrixAt(i, m);
      col.setHSL(0.4 + rand() * 0.07, 0.42 + rand() * 0.2, 0.07 + rand() * 0.07);
      mesh.setColorAt(i, col);
    });
    mesh.count = list.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.frustumCulled = false;
    group.add(mesh);
  });

  // ---- 远岸林线（低面数剪影，被雾染成深蓝）----
  // 6 层参差的小圆锥叠起来，轮廓有锯齿感，不再是一个光滑大圆锥
  const cones = [];
  for (let i = 0; i < 6; i++) {
    const f = i / 5;
    const r = 0.5 * (1 - f * 0.82) * (0.9 + rand() * 0.2);
    const hh = 0.26 + 0.04 * rand();
    const c = new THREE.ConeGeometry(r, hh, 7, 1);
    c.rotateY(rand() * 3);
    c.translate(0, 0.08 + f * 0.74 + hh / 2, 0);
    cones.push(c);
  }
  const topC = new THREE.ConeGeometry(0.05, 0.2, 5, 1);
  topC.translate(0, 0.9, 0);
  cones.push(topC);
  const farGeo = mergeGeometries(cones, false);
  const FAR = 520;
  const farMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1 });
  const far = new THREE.InstancedMesh(farGeo, farMat, FAR);
  let n = 0;
  let guard = 0;
  while (n < FAR && guard++ < 6000) {
    const x = -230 + rand() * 460;
    const z = lerp(farShoreZ(noise, x) - 3, -215, Math.pow(rand(), 1.5));
    const h = 4 + rand() * 5 + (-z - 36) * 0.03;      // 越远的树视觉上越小，真实高度略大
    e.set(0, rand() * 6.28, 0);
    q.setFromEuler(e);
    const wd = h * (0.38 + rand() * 0.14);
    m.compose(new THREE.Vector3(x, 0.1, z), q, new THREE.Vector3(wd, h, wd));
    far.setMatrixAt(n, m);
    col.setHSL(0.6 + rand() * 0.03, 0.5, 0.045 + rand() * 0.035);
    far.setColorAt(n, col);
    n++;
  }
  far.count = n;
  far.instanceMatrix.needsUpdate = true;
  far.instanceColor.needsUpdate = true;
  far.frustumCulled = false;
  group.add(far);

  return group;
}

// ---------------------------------------------------------------
//  远岸的土地：凹凸不平的岸线，把"冰面直接接天空"的那条直线遮掉
// ---------------------------------------------------------------
export function createFarLand(noise) {
  const W = 560, D = 240;
  const geo = new THREE.PlaneGeometry(W, D, 280, 96);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i) - 36 - D / 2;
    const shore = farShoreZ(noise, x);
    const t = smoothstep(shore + 2.5, shore - 2.5, z);
    const bump = (noise.fbm(x * 0.05, z * 0.05) - 0.5) * 1.2 * t;
    p.setX(i, x);
    p.setZ(i, z);
    p.setY(i, lerp(-0.7, 0.2 + bump, t));
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({
      color: '#46598f', roughness: 1, emissive: new THREE.Color('#0a1640'), emissiveIntensity: 0.5,
    })
  );
  return mesh;
}

// ---------------------------------------------------------------
//  天际线山脊（两层，淡蓝色空气透视）
// ---------------------------------------------------------------
export function createHills(noise) {
  const group = new THREE.Group();
  const ridge = (z, base, amp, seed, color) => {
    const shape = new THREE.Shape();
    shape.moveTo(-700, -6);
    for (let x = -700; x <= 700; x += 8) {
      const h = base + amp * (noise.fbm(x * 0.008 + seed, seed) * 1.4 + 0.4 * noise.fbm(x * 0.03 + seed, 2.0));
      shape.lineTo(x, h);
    }
    shape.lineTo(700, -6);
    shape.closePath();
    const mesh = new THREE.Mesh(
      new THREE.ShapeGeometry(shape),
      new THREE.MeshBasicMaterial({ color, fog: false })
    );
    mesh.position.set(0, 0, z);
    return mesh;
  };
  group.add(ridge(-300, 4, 40, 3.1, '#143a8a'));
  group.add(ridge(-262, 2, 26, 8.4, '#0d2a6c'));
  return group;
}
