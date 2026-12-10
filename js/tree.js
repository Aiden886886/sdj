import * as THREE from 'three';
import { CONFIG } from './config.js';
import { shared, mulberry32, clamp, lerp } from './utils.js';
import { glowTexture, starBurstTexture, giftTexture } from './textures.js';
import { createSparkleMaterial, createSparkles } from './sparkle-material.js';

import { basisMatrixTo, foliageTexture, makeFoliageMaterial } from './foliage.js';

const _m = new THREE.Matrix4();
// 沿用原来的写法：结果写进共享矩阵 _m
const basisMatrix = (pos, dir, wide, long, thick) => basisMatrixTo(_m, pos, dir, wide, long, thick);

function starShape(outer, inner, points = 5) {
  const s = new THREE.Shape();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = Math.PI / 2 + (i * Math.PI) / points;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y); else s.lineTo(x, y);
  }
  s.closePath();
  return s;
}

function starGeometry(outer, inner, depth, bevel) {
  const g = new THREE.ExtrudeGeometry(starShape(outer, inner), {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.8,
    bevelSegments: 2,
  });
  g.translate(0, 0, -depth / 2);
  return g;
}

// ---------- 礼物盒 ----------
function makeGift({ w, h, d, box, rib, pat, acc }, seed, snowMat) {
  const g = new THREE.Group();
  const boxMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: giftTexture(pat, box, acc, seed),
    roughness: 0.45,
    metalness: 0.05,
    emissive: new THREE.Color(box),
    emissiveIntensity: 0.07,
  });
  const ribMat = new THREE.MeshStandardMaterial({
    color: rib,
    roughness: 0.3,
    metalness: 0.65,
    emissive: new THREE.Color(rib),
    emissiveIntensity: 0.18,
  });
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), boxMat);
  body.position.y = h / 2;
  g.add(body);

  const rw = Math.min(w, d) * 0.17;
  const rv = new THREE.Mesh(new THREE.BoxGeometry(rw, h * 1.006, d * 1.012), ribMat);
  const rh = new THREE.Mesh(new THREE.BoxGeometry(w * 1.012, h * 1.004, rw), ribMat);
  rv.position.y = rh.position.y = h / 2;
  g.add(rv, rh);

  // 蝴蝶结
  const r = Math.min(w, d) * 0.2;
  const tor = new THREE.TorusGeometry(r, r * 0.3, 10, 24);
  const loopL = new THREE.Mesh(tor, ribMat);
  const loopR = new THREE.Mesh(tor, ribMat);
  loopL.position.set(-r * 0.95, h + r * 0.55, 0);
  loopR.position.set(r * 0.95, h + r * 0.55, 0);
  loopL.rotation.z = 0.55;
  loopR.rotation.z = -0.55;
  loopL.scale.z = loopR.scale.z = 0.65;
  const knot = new THREE.Mesh(new THREE.SphereGeometry(r * 0.42, 14, 10), ribMat);
  knot.position.y = h + r * 0.28;
  g.add(loopL, loopR, knot);

  // 顶上一小撮积雪
  const lump = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8), snowMat);
  lump.scale.set(w * 0.28, 0.07, d * 0.2);
  lump.position.set(w * 0.22, h + 0.01, d * 0.22);
  g.add(lump);
  return g;
}

// ---------- 彗星般流动的光带 ----------
const RIBBON_VERT = /* glsl */ `
  uniform float uTime, uScale, uSpeed, uOffset, uCount, uSizeMul;
  attribute float aT, aSeed;
  varying float vB;
  varying float vMix;
  void main() {
    float head = fract(uTime * uSpeed + uOffset);
    float age = fract((head - aT) * uCount);
    float b = pow(1.0 - age, 3.2);
    float endFade = smoothstep(0.0, 0.03, aT) * smoothstep(1.0, 0.94, aT);
    float tw = 0.75 + 0.25 * sin(uTime * 3.0 + aSeed * 40.0);
    vB = (0.18 + b * 1.5) * endFade * tw;
    vMix = b;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float sz = (0.04 + 0.10 * b + aSeed * 0.03) * uSizeMul;
    gl_PointSize = clamp(sz * uScale / max(-mv.z, 0.001), 1.0, 70.0);
  }
`;
const RIBBON_FRAG = /* glsl */ `
  uniform vec3 uColA, uColB;
  varying float vB;
  varying float vMix;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float d = length(p) * 2.0;
    if (d > 1.0) discard;
    float g = exp(-d * d * 5.0);
    vec3 col = mix(uColA, uColB, vMix * vMix);
    gl_FragColor = vec4(col * g * vB, 1.0);
  }
`;

function createRibbon({ rand, envR, H, turns, phase, radOffset, tube, speed, offset, count, colA, colB }) {
  const pts = [];
  const N = 300;
  const y0 = 0.45, y1 = H - 0.35;
  for (let i = 0; i <= N; i++) {
    const s = i / N;
    const y = lerp(y0, y1, s);
    const ang = phase + turns * Math.PI * 2 * s;
    const rad = envR(y) * 1.1 + radOffset + 0.22 * Math.sin(s * Math.PI * 3 + phase * 2);
    pts.push(new THREE.Vector3(Math.cos(ang) * rad, y, Math.sin(ang) * rad));
  }
  const curve = new THREE.CatmullRomCurve3(pts);

  const g = new THREE.Group();

  // 细细的发光丝带
  const tubeMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(colA).multiplyScalar(1.4),
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 420, tube, 6, false), tubeMat));

  // 沿丝带流动的光点
  const P = 1500;
  const pos = new Float32Array(P * 3);
  const aT = new Float32Array(P);
  const aSeed = new Float32Array(P);
  const tmp = new THREE.Vector3();
  for (let i = 0; i < P; i++) {
    const t = (i + rand()) / P;
    curve.getPointAt(t, tmp);
    const spread = 0.025 + rand() * rand() * 0.18;
    pos[i * 3] = tmp.x + (rand() - 0.5) * spread * 2;
    pos[i * 3 + 1] = tmp.y + (rand() - 0.5) * spread * 2;
    pos[i * 3 + 2] = tmp.z + (rand() - 0.5) * spread * 2;
    aT[i] = t;
    aSeed[i] = rand();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aT', new THREE.BufferAttribute(aT, 1));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(aSeed, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: shared.uTime,
      uScale: shared.uScale,
      uSpeed: { value: speed },
      uOffset: { value: offset },
      uCount: { value: count },
      uSizeMul: { value: 1 },
      uColA: { value: new THREE.Color(colA).multiplyScalar(1.1) },
      uColB: { value: new THREE.Color(colB).multiplyScalar(1.25) },
    },
    vertexShader: RIBBON_VERT,
    fragmentShader: RIBBON_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  g.add(points);
  return g;
}

// =====================================================================
export function createTree() {
  const cfg = CONFIG.tree;
  const rand = mulberry32(1337);
  const H = cfg.height, R = cfg.radius, T = cfg.tiers;

  const root = new THREE.Group();       // 由 main.js 摆放位置
  const turntable = new THREE.Group();  // 缓慢自转
  root.add(turntable);

  // ---------- 外轮廓：高度 -> 半径 ----------
  const ytMin = 0.55, ytMax = H - 0.75;
  const span = ytMax - ytMin + 1.0;
  const envR = (y) => R * Math.pow(clamp(1 - (y - ytMin) / span, 0.03, 1), 0.95);

  // ---------- 生成枝条数据 ----------
  const branches = [];
  for (let i = 0; i < T; i++) {
    const f = i / (T - 1);
    const yt = lerp(ytMin, ytMax, f);
    const reach = envR(yt);
    const droop = lerp(0.52, 0.30, f);
    const L0 = reach / Math.cos(droop);
    const baseY = yt + reach * Math.tan(droop);
    const n = Math.round(14 + 32 * (reach / R));
    const off = (i % 2) * 0.5;
    for (let k = 0; k < n; k++) {
      const ang = ((k + off) / n) * Math.PI * 2 + (rand() - 0.5) * 0.28;
      const L = L0 * (0.9 + rand() * 0.22);
      const dd = droop + (rand() - 0.5) * 0.14;
      const dir = new THREE.Vector3(Math.cos(ang) * Math.cos(dd), -Math.sin(dd), Math.sin(ang) * Math.cos(dd));
      const base = new THREE.Vector3(0, baseY + (rand() - 0.5) * 0.14, 0);
      const w = 0.17 * L + 0.2;
      branches.push({ base, dir, L, w, th: w * 0.42, tier: i });
    }
  }

  // ---------- 内芯（填补缝隙的深色锥体）+ 树干 ----------
  const core = new THREE.Mesh(
    new THREE.ConeGeometry(R * 0.62, H - 0.6, 20, 1, true),
    new THREE.MeshStandardMaterial({ color: '#04180f', roughness: 1, side: THREE.DoubleSide })
  );
  core.position.y = (H - 0.6) / 2 + 0.55;
  turntable.add(core);

  // 分层"裙摆"内壳：让轮廓饱满、不透光；枝条和小枝再叠在它外面
  const prof = [new THREE.Vector2(0.01, 0.3)];
  const gap = (ytMax - ytMin) / (T - 1);
  for (let i = 0; i < T; i++) {
    const yt = lerp(ytMin, ytMax, i / (T - 1));
    const r = envR(yt);
    prof.push(new THREE.Vector2(r * 0.74, yt));
    prof.push(new THREE.Vector2(r * 0.42, yt + gap * 0.95));
  }
  prof.push(new THREE.Vector2(0.01, H - 0.15));
  const shellTex = foliageTexture(rand);
  const shell = new THREE.Mesh(
    new THREE.LatheGeometry(prof, 56),
    (() => { const m = makeFoliageMaterial(shellTex, 0x1f7a52); m.side = THREE.DoubleSide; return m; })()
  );
  turntable.add(shell);

  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.3, 0.46, 1.4, 14),
    new THREE.MeshStandardMaterial({ color: '#3b2314', roughness: 0.95 })
  );
  trunk.position.y = 0.6;
  turntable.add(trunk);

  // ---------- 枝叶：粗枝 + 针叶小枝（两个 InstancedMesh）----------
  const foliageTex = foliageTexture(rand);
  const foliageMat = makeFoliageMaterial(foliageTex);
  const coneGeo = new THREE.CylinderGeometry(0.4, 1, 1, 10, 1, false);
  coneGeo.translate(0, 0.5, 0);
  const needleGeo = new THREE.CylinderGeometry(0.22, 1, 1, 6, 1, false);
  needleGeo.translate(0, 0.5, 0);

  // 手机等触屏设备减少针叶数量，保证流畅
  const SPRIGS = matchMedia('(pointer: coarse)').matches ? 7000 : 14000;
  const foliage = new THREE.InstancedMesh(coneGeo, foliageMat, branches.length);
  const needles = new THREE.InstancedMesh(needleGeo, foliageMat, SPRIGS);
  const color = new THREE.Color();
  const palette = [[0.39, 0.78, 0.13], [0.42, 0.72, 0.15], [0.36, 0.7, 0.11], [0.45, 0.65, 0.13], [0.40, 0.8, 0.16]];
  const setCol = (mesh, i, lightBoost = 0) => {
    const pal = palette[Math.floor(rand() * palette.length)];
    color.setHSL(pal[0] + (rand() - 0.5) * 0.03, pal[1], pal[2] + rand() * 0.07 + lightBoost);
    mesh.setColorAt(i, color);
  };
  branches.forEach((b, i) => {
    foliage.setMatrixAt(i, basisMatrix(b.base, b.dir, b.w, b.L, b.th));
    setCol(foliage, i);
  });

  // 针叶小枝：数量多、很细，让轮廓毛茸茸
  const tip = new THREE.Vector3();
  const sd = new THREE.Vector3();
  const sp = new THREE.Vector3();
  const sprigs = [];
  for (let i = 0; i < SPRIGS; i++) {
    const b = branches[Math.floor(rand() * branches.length)];
    const t = rand() < 0.7 ? 0.6 + rand() * 0.48 : 0.28 + rand() * 0.5; // 多数集中在枝尖
    const rt = b.w * (1 - 0.78 * Math.min(t, 1));
    tip.copy(b.base).addScaledVector(b.dir, b.L * t);
    sd.set(rand() - 0.5, (rand() - 0.5) * 0.9 - 0.25, rand() - 0.5).multiplyScalar(1.4).add(b.dir).normalize();
    sp.copy(tip).add(new THREE.Vector3(rand() - 0.5, rand() - 0.3, rand() - 0.5).multiplyScalar(rt * 1.5));
    const len = (0.26 + rand() * 0.42) * (0.55 + 0.45 * (b.L / (R * 1.1)));
    const wd = 0.04 + rand() * 0.055;
    needles.setMatrixAt(i, basisMatrix(sp, sd, wd, len, wd));
    setCol(needles, i, 0.015);
    sprigs.push(sp.clone());
  }
  for (const m of [foliage, needles]) {
    m.instanceMatrix.needsUpdate = true;
    m.instanceColor.needsUpdate = true;
    m.frustumCulled = false;
  }
  turntable.add(foliage, needles);

  // ---------- 积雪团块 ----------
  const snowMat = new THREE.MeshStandardMaterial({
    color: '#dbe8ff',
    roughness: 0.7,
    emissive: new THREE.Color('#2a4585'),
    emissiveIntensity: 0.45,
  });
  const LUMPS = 110;
  const lumps = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 7), snowMat, LUMPS);
  for (let i = 0; i < LUMPS; i++) {
    const b = branches[Math.floor(rand() * branches.length)];
    const t = 0.28 + rand() * 0.6;
    const rt = b.w * (1 - 0.78 * t);
    const p = b.base.clone().addScaledVector(b.dir, b.L * t);
    p.y += b.th * (1 - 0.78 * t) * 0.8;
    const s = 0.07 + rand() * 0.13;
    basisMatrix(p, b.dir, rt * 0.6 + s * 0.4, s * 1.5, s * 0.4);
    _m.multiply(new THREE.Matrix4().makeTranslation(0, 0.5, 0)); // 让球体沿枝条方向居中
    lumps.setMatrixAt(i, _m);
  }
  lumps.instanceMatrix.needsUpdate = true;
  lumps.frustumCulled = false;
  turntable.add(lumps);

  // 树尖
  const leader = new THREE.Mesh(coneGeo, foliageMat);
  leader.scale.set(0.32, 1.25, 0.32);
  leader.position.y = H - 1.0;
  leader.material = foliageMat;
  turntable.add(leader);

  // ---------- 彩灯 ----------
  const sparkleMat = createSparkleMaterial({ twinkle: 1 });
  const lightColors = [
    ['#ffd27a', 0.46], ['#ffb347', 0.26], ['#fff0cf', 0.07], ['#ff7aa8', 0.06], ['#ff4d4d', 0.06], ['#7cc8ff', 0.07], ['#ffe2a8', 0.02],
  ];
  const pickLightColor = () => {
    let r = rand();
    for (const [c, p] of lightColors) { if ((r -= p) < 0) return c; }
    return lightColors[0][0];
  };
  const lp = [], lc = [], ls = [], lph = [];
  const tmpC = new THREE.Color();
  const pushLight = (v, big = false) => {
    // 沿半径方向把灯向外抬出叶面，避免被针叶遮住
    const rl = Math.hypot(v.x, v.z) || 1;
    const off = 0.16 + rand() * 0.18;
    lp.push(v.x + (v.x / rl) * off, v.y + 0.05, v.z + (v.z / rl) * off);
    tmpC.set(pickLightColor());
    lc.push(tmpC.r, tmpC.g, tmpC.b);
    ls.push(big ? 0.34 + rand() * 0.14 : 0.09 + rand() * 0.08);
    lph.push(rand());
  };
  const perBranch = cfg.lightCount;
  for (const b of branches) {
    const k = Math.round((3 + rand() * 3) * perBranch);
    for (let j = 0; j < k; j++) {
      const t = 0.3 + rand() * 0.7;
      const rt = b.w * (1 - 0.78 * t);
      const p = b.base.clone().addScaledVector(b.dir, b.L * t);
      p.x += (rand() - 0.5) * rt * 1.2;
      p.z += (rand() - 0.5) * rt * 1.2;
      p.y += b.th * (1 - 0.7 * t) * 0.9 + 0.03;
      pushLight(p, rand() < 0.1);
    }
  }
  for (let i = 0; i < sprigs.length; i += 3) {
    if (rand() < 0.5 * perBranch) pushLight(sprigs[i], rand() < 0.04);
  }
  const lights = createSparkles(
    sparkleMat,
    new Float32Array(lp), new Float32Array(lc), new Float32Array(ls), new Float32Array(lph)
  );
  turntable.add(lights);

  // ---------- 玻璃球挂饰 ----------
  const orbCols = ['#d0121c', '#e5202b', '#b30f19', '#f2b94a', '#d0121c', '#e9ecf4', '#c8a13a', '#1d4fa8'];
  const ORB = 96;
  const orbs = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 28, 20),
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      metalness: 0.7,
      roughness: 0.16,
      clearcoat: 1,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.5,
    }),
    ORB
  );
  const caps = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.4, 0.5, 0.5, 10),
    new THREE.MeshStandardMaterial({ color: '#ffd36b', metalness: 0.9, roughness: 0.25, emissive: '#7a5000', emissiveIntensity: 0.5 }),
    ORB
  );
  const placed = [];
  let oi = 0, tries = 0;
  while (oi < ORB && tries++ < 4000) {
    const b = branches[Math.floor(rand() * branches.length)];
    if (b.tier < 1) continue;
    const t = 0.68 + rand() * 0.3;
    const rad = 0.14 + rand() * 0.08 + (1 - b.tier / T) * 0.05;
    const p = b.base.clone().addScaledVector(b.dir, b.L * t);
    p.y -= 0.12 + rad;
    p.x += b.dir.x * 0.12;
    p.z += b.dir.z * 0.12;
    if (placed.some((q) => q.distanceToSquared(p) < 0.5)) continue;
    placed.push(p);
    _m.compose(p, new THREE.Quaternion(), new THREE.Vector3(rad, rad, rad));
    orbs.setMatrixAt(oi, _m);
    tmpC.set(orbCols[Math.floor(rand() * orbCols.length)]);
    orbs.setColorAt(oi, tmpC);
    _m.compose(new THREE.Vector3(p.x, p.y + rad * 1.08, p.z), new THREE.Quaternion(), new THREE.Vector3(rad * 0.45, rad * 0.35, rad * 0.45));
    caps.setMatrixAt(oi, _m);
    oi++;
  }
  orbs.count = caps.count = oi;
  orbs.instanceMatrix.needsUpdate = caps.instanceMatrix.needsUpdate = true;
  orbs.instanceColor.needsUpdate = true;
  orbs.frustumCulled = caps.frustumCulled = false;
  turntable.add(orbs, caps);

  // ---------- 小金星挂饰 ----------
  const STARS = 16;
  const smallStars = new THREE.InstancedMesh(
    starGeometry(0.2, 0.09, 0.06, 0.025),
    new THREE.MeshStandardMaterial({
      color: '#ffd77a', emissive: '#ff9a00', emissiveIntensity: 1.9, metalness: 0.5, roughness: 0.3,
    }),
    STARS
  );
  const q = new THREE.Quaternion();
  const eul = new THREE.Euler();
  let si = 0;
  tries = 0;
  while (si < STARS && tries++ < 2000) {
    const b = branches[Math.floor(rand() * branches.length)];
    if (b.tier < 2 || b.tier > T - 3) continue;
    const t = 0.7 + rand() * 0.25;
    const p = b.base.clone().addScaledVector(b.dir, b.L * t);
    p.y -= 0.22;
    if (placed.some((o) => o.distanceToSquared(p) < 0.5)) continue;
    placed.push(p);
    eul.set(0, Math.atan2(b.dir.x, b.dir.z), (rand() - 0.5) * 0.4); // 正面朝外
    q.setFromEuler(eul);
    _m.compose(p, q, new THREE.Vector3(1, 1, 1));
    smallStars.setMatrixAt(si++, _m);
  }
  smallStars.count = si;
  smallStars.instanceMatrix.needsUpdate = true;
  smallStars.frustumCulled = false;
  turntable.add(smallStars);

  // ---------- 金色螺旋光带 ----------
  const ribbons = new THREE.Group();
  const ribbonDefs = [
    { turns: 3.1, phase: 0.0, radOffset: 0.34, tube: 0.026, speed: 0.085, offset: 0.0, count: 2, colA: '#ffb347', colB: '#fff0c8' },
    { turns: 2.3, phase: 2.2, radOffset: 0.55, tube: 0.022, speed: 0.07, offset: 0.35, count: 2, colA: '#ff9f43', colB: '#ffe9b8' },
    { turns: 3.8, phase: 4.1, radOffset: 0.2, tube: 0.018, speed: 0.1, offset: 0.7, count: 3, colA: '#ffd36b', colB: '#ffffff' },
  ];
  for (const d of ribbonDefs) ribbons.add(createRibbon({ rand, envR, H, ...d }));
  turntable.add(ribbons);

  // ---------- 树顶星星 ----------
  const topStar = new THREE.Group();
  topStar.position.y = H + 0.2;
  const starMesh = new THREE.Mesh(
    starGeometry(0.52, 0.23, 0.15, 0.05),
    new THREE.MeshStandardMaterial({
      color: '#ffe6a0', emissive: '#ffa51a', emissiveIntensity: 1.7, metalness: 0.4, roughness: 0.25,
    })
  );
  topStar.add(starMesh);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture(256), color: '#ffb84d', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.3,
  }));
  halo.scale.setScalar(2.6);
  const burst = new THREE.Sprite(new THREE.SpriteMaterial({
    map: starBurstTexture(512), color: '#ffd9a0', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 1,
  }));
  burst.scale.setScalar(4.6);
  topStar.add(halo, burst);
  const starLight = new THREE.PointLight('#ffcf80', 9, 7, 1.6);
  topStar.add(starLight);
  turntable.add(topStar);

  // ---------- 魔法光尘 ----------
  const DUST = 520;
  const dp = new Float32Array(DUST * 3), dc = new Float32Array(DUST * 3), ds = new Float32Array(DUST), dph = new Float32Array(DUST);
  const dustCols = ['#ffd98a', '#ffb347', '#ffe9c4', '#b9dcff'];
  for (let i = 0; i < DUST; i++) {
    const a = rand() * Math.PI * 2;
    const rr = Math.sqrt(rand()) * (R + 1.3);
    dp[i * 3] = Math.cos(a) * rr;
    dp[i * 3 + 1] = rand() * (H + 1.6);
    dp[i * 3 + 2] = Math.sin(a) * rr;
    tmpC.set(dustCols[Math.floor(rand() * dustCols.length)]);
    dc[i * 3] = tmpC.r; dc[i * 3 + 1] = tmpC.g; dc[i * 3 + 2] = tmpC.b;
    ds[i] = 0.05 + rand() * 0.09;
    dph[i] = rand();
  }
  turntable.add(createSparkles(
    createSparkleMaterial({ twinkle: 1, rise: true, riseHeight: H + 1.6 }),
    dp, dc, ds, dph
  ));

  // ---------- 树下积雪堆 ----------
  const moundR = 4.6;
  const moundGeo = new THREE.CircleGeometry(moundR, 96, 0, Math.PI * 2);
  moundGeo.rotateX(-Math.PI / 2);
  const mp = moundGeo.attributes.position;
  for (let i = 0; i < mp.count; i++) {
    const x = mp.getX(i), z = mp.getZ(i);
    const r = Math.hypot(x, z) / moundR;
    const bump = Math.sin(x * 1.7) * Math.cos(z * 1.3) * 0.035 + Math.sin(x * 4.1 + z * 3.3) * 0.012;
    mp.setY(i, 0.34 * (1 - Math.pow(r, 2.0)) - 0.05 + bump * (1 - r));
  }
  moundGeo.computeVertexNormals();
  const mound = new THREE.Mesh(moundGeo, new THREE.MeshStandardMaterial({
    color: '#7f92c8', roughness: 0.9, emissive: '#0e1d55', emissiveIntensity: 0.4,
  }));
  turntable.add(mound);

  // ---------- 礼物 ----------
  const giftDefs = [
    { x: -1.75, z: 2.75, w: 0.95, h: 0.75, d: 0.85, rot: 0.45, box: '#c4121f', rib: '#ffcf5a', pat: 'flakes', acc: '#ffd9d9' },
    { x: -0.45, z: 3.25, w: 0.68, h: 0.55, d: 0.68, rot: -0.3, box: '#f3ead8', rib: '#d4161f', pat: 'dots', acc: '#d4161f' },
    { x: 0.95, z: 3.0, w: 1.2, h: 0.92, d: 1.05, rot: 0.2, box: '#b30f1b', rib: '#ffd36b', pat: 'stripes', acc: '#8a0a14' },
    { x: 2.5, z: 2.25, w: 0.82, h: 0.66, d: 0.82, rot: -0.55, box: '#1a4a9a', rib: '#e3ebf8', pat: 'flakes', acc: '#cfe2ff' },
    { x: -3.05, z: 1.15, w: 0.72, h: 0.9, d: 0.72, rot: 0.8, box: '#0e6b46', rib: '#ffd36b', pat: 'trees', acc: '#9fe7bf' },
    { x: 3.25, z: 0.4, w: 0.95, h: 0.62, d: 0.9, rot: 0.1, box: '#d9a53a', rib: '#c4121f', pat: 'stripes', acc: '#b9801f' },
    { x: -2.7, z: -1.4, w: 0.85, h: 0.7, d: 0.85, rot: 0.3, box: '#c4121f', rib: '#ffd36b', pat: 'dots', acc: '#ffb3b3' },
    { x: 1.2, z: -3.1, w: 0.9, h: 0.75, d: 0.8, rot: -0.2, box: '#1a4a9a', rib: '#ffd36b', pat: 'stripes', acc: '#2a63c4' },
    { x: 0.15, z: 3.05, w: 0.4, h: 0.34, d: 0.4, rot: 0.9, box: '#f3ead8', rib: '#c4121f', pat: 'dots', acc: '#c4121f', y: 0.92 }, // 叠在大礼物上
    { x: -1.7, z: 2.7, w: 0.5, h: 0.42, d: 0.5, rot: -0.6, box: '#d9a53a', rib: '#c4121f', pat: 'snow', acc: '#fff3c9', y: 0.75 },
  ];
  // 前排礼物整体向外挪一点，露出树裙之外
  giftDefs.forEach((d) => { d.x *= 1.22; d.z *= 1.22; });
  // 叠放的小礼物放到对应大礼物上面
  giftDefs[8].x = giftDefs[2].x; giftDefs[8].z = giftDefs[2].z;
  giftDefs[9].x = giftDefs[0].x; giftDefs[9].z = giftDefs[0].z;
  giftDefs.forEach((d, i) => {
    const g = makeGift(d, i + 3, snowMat);
    const baseY = d.y !== undefined ? d.y : 0.26 * (1 - Math.pow(Math.hypot(d.x, d.z) / moundR, 2)) - 0.04;
    g.position.set(d.x, Math.max(baseY, -0.02), d.z);
    g.rotation.y = d.rot;
    turntable.add(g);
  });

  // ---------- 灯光（只照亮树和礼物）----------
  const innerLight = new THREE.PointLight('#ffa860', 18, 12, 1.7);
  innerLight.position.set(0, H * 0.48, 0);
  const frontLight = new THREE.PointLight('#ffc27a', 5, 9, 1.8);
  frontLight.position.set(0, 1.6, 4.6);
  root.add(innerLight, frontLight);

  // ---------- 每帧更新 ----------
  return {
    root,
    turntable,
    height: H,
    update(dt, t) {
      turntable.rotation.y += dt * cfg.rotateSpeed;
      ribbons.rotation.y += dt * 0.11;
      const pulse = 1 + Math.sin(t * 2.1) * 0.06 + Math.sin(t * 5.3) * 0.025;
      halo.scale.setScalar(2.6 * pulse);
      burst.scale.setScalar(4.6 * (0.94 + 0.06 * Math.sin(t * 1.7)));
      burst.material.rotation = Math.sin(t * 0.4) * 0.08;
      starLight.intensity = 9 * pulse;
      topStar.rotation.y = -turntable.rotation.y + Math.sin(t * 0.6) * 0.2;
    },
  };
}
