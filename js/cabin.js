import * as THREE from 'three';
import { mulberry32 } from './utils.js';
import { glowTexture } from './textures.js';

// 小木屋：本地坐标 y=0 为地面，正面朝 +z，宽约 3.2

function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

// 原木墙：一根根横向圆木，带木纹、节疤和明暗
function logTexture(rand, logs = 8) {
  return canvasTex(512, 256, (ctx, w, h) => {
    const lh = h / logs;
    for (let i = 0; i < logs; i++) {
      const y = i * lh;
      const g = ctx.createLinearGradient(0, y, 0, y + lh);
      g.addColorStop(0, '#7d5636');
      g.addColorStop(0.35, '#6a4528');
      g.addColorStop(0.8, '#43291a');
      g.addColorStop(1, '#241409'); // 圆木之间的缝隙阴影
      ctx.fillStyle = g;
      ctx.fillRect(0, y, w, lh);
      // 木纹
      for (let k = 0; k < 46; k++) {
        ctx.strokeStyle = `rgba(${20 + rand() * 25},${10 + rand() * 12},5,${0.15 + rand() * 0.25})`;
        ctx.lineWidth = 0.6 + rand() * 1.4;
        const yy = y + 2 + rand() * (lh - 4);
        ctx.beginPath();
        ctx.moveTo(rand() * w * 0.4, yy);
        ctx.bezierCurveTo(w * 0.3, yy + (rand() - 0.5) * 4, w * 0.6, yy + (rand() - 0.5) * 4, w, yy + (rand() - 0.5) * 3);
        ctx.stroke();
      }
      // 节疤
      if (rand() < 0.5) {
        const kx = rand() * w, ky = y + lh * (0.3 + rand() * 0.4);
        ctx.fillStyle = 'rgba(30,16,8,0.55)';
        ctx.beginPath();
        ctx.ellipse(kx, ky, 7 + rand() * 6, 4 + rand() * 3, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });
}

// 烟囱：灰色石砖
function stoneTexture(rand) {
  return canvasTex(128, 256, (ctx, w, h) => {
    ctx.fillStyle = '#4a4f5c';
    ctx.fillRect(0, 0, w, h);
    const rows = 8;
    for (let r = 0; r < rows; r++) {
      const y = (r * h) / rows;
      let x = -(r % 2) * 16;
      while (x < w) {
        const bw = 26 + rand() * 18;
        const l = 70 + rand() * 40;
        ctx.fillStyle = `rgb(${l},${l + 4},${l + 14})`;
        ctx.fillRect(x + 2, y + 2, bw - 3, h / rows - 3);
        x += bw;
      }
    }
  });
}

// 暖光窗户：渐变的暖黄 + 十字窗棂 + 窗帘暗影
function windowTexture() {
  return canvasTex(128, 160, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h * 0.55, 4, w / 2, h * 0.55, h * 0.75);
    g.addColorStop(0, '#fff1c8');
    g.addColorStop(0.5, '#ffbf6a');
    g.addColorStop(1, '#e8782a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // 窗帘
    const cg = ctx.createLinearGradient(0, 0, w, 0);
    cg.addColorStop(0, 'rgba(120,40,20,0.55)');
    cg.addColorStop(0.2, 'rgba(120,40,20,0)');
    cg.addColorStop(0.8, 'rgba(120,40,20,0)');
    cg.addColorStop(1, 'rgba(120,40,20,0.55)');
    ctx.fillStyle = cg;
    ctx.fillRect(0, 0, w, h);
    // 窗棂
    ctx.fillStyle = '#2a170b';
    ctx.fillRect(w / 2 - 3, 0, 6, h);
    ctx.fillRect(0, h * 0.5 - 3, w, 6);
    ctx.fillRect(0, 0, w, 5);
    ctx.fillRect(0, h - 5, w, 5);
    ctx.fillRect(0, 0, 5, h);
    ctx.fillRect(w - 5, 0, 5, h);
  });
}

// 雪地上的暖光斑
function lightPoolTexture() {
  return canvasTex(256, 256, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,190,110,0.95)');
    g.addColorStop(0.4, 'rgba(255,150,70,0.4)');
    g.addColorStop(1, 'rgba(255,120,40,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }, false);
}

export function createCabin() {
  const rand = mulberry32(555);
  const group = new THREE.Group();

  const woodTex = logTexture(rand, 8);
  const wallMat = new THREE.MeshStandardMaterial({
    map: woodTex, bumpMap: woodTex, bumpScale: 2.2, roughness: 0.9,
    emissive: new THREE.Color('#2a1206'), emissiveIntensity: 0.35,
  });
  const darkWood = new THREE.MeshStandardMaterial({ color: '#2a1a10', roughness: 0.9 });
  const snowMat = new THREE.MeshStandardMaterial({
    color: '#aebfe6', roughness: 0.85,
    emissive: new THREE.Color('#142666'), emissiveIntensity: 0.4,
  });
  const shingle = new THREE.MeshStandardMaterial({ color: '#2b2230', roughness: 0.95 });

  const WALL_W = 3.2, WALL_H = 1.7, WALL_D = 2.3;

  // ---- 墙体 ----
  const body = new THREE.Mesh(new THREE.BoxGeometry(WALL_W, WALL_H, WALL_D), wallMat);
  body.position.y = WALL_H / 2;
  group.add(body);

  // ---- 山墙（三角）----
  const pitch = 0.62;
  const hs = WALL_W / 2;
  const gableH = hs * Math.tan(pitch);
  const tri = new THREE.Shape();
  tri.moveTo(-hs, 0); tri.lineTo(hs, 0); tri.lineTo(0, gableH); tri.closePath();
  const triGeo = new THREE.ShapeGeometry(tri);
  const uv = triGeo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) + hs) / WALL_W, uv.getY(i) / WALL_H);
  const gF = new THREE.Mesh(triGeo, wallMat);
  gF.position.set(0, WALL_H, WALL_D / 2 + 0.001);
  const gB = gF.clone();
  gB.position.z = -WALL_D / 2 - 0.001;
  gB.rotation.y = Math.PI;
  group.add(gF, gB);

  // ---- 屋顶：两块木瓦板 + 厚厚一层积雪 ----
  const over = 0.3;
  const spanH = hs + over;
  const slabL = spanH / Math.cos(pitch);
  const slabD = WALL_D + 0.6;
  const roof = new THREE.Group();
  roof.position.y = WALL_H;
  const snowGeo = new THREE.BoxGeometry(slabL + 0.08, 0.2, slabD + 0.12, 16, 1, 12);
  {
    const pos = snowGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const lump = Math.sin(x * 3.1 + z * 1.7) * 0.025 + Math.sin(x * 7.3 - z * 4.1) * 0.012;
      if (y > 0) pos.setY(i, y + lump + 0.03);
      // 边缘圆润、略微下垂
      const edge = Math.max(Math.abs(z) - slabD / 2 + 0.1, 0) * 1.6 + Math.max(Math.abs(x) - slabL / 2 + 0.1, 0) * 1.2;
      pos.setY(i, pos.getY(i) - edge * 0.5);
    }
    snowGeo.computeVertexNormals();
  }
  for (const side of [-1, 1]) {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(slabL, 0.1, slabD), shingle);
    const snow = new THREE.Mesh(snowGeo, snowMat);
    snow.position.y = 0.14;
    const holder = new THREE.Group();
    holder.add(slab, snow);
    holder.position.set(side * (spanH / 2) * 1.0, (spanH / 2) * Math.tan(pitch) - 0.02, 0);
    holder.rotation.z = -side * pitch;
    roof.add(holder);
  }
  // 屋脊积雪
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, slabD + 0.04), snowMat);
  ridge.position.y = spanH * Math.tan(pitch) + 0.06;
  roof.add(ridge);
  group.add(roof);

  // ---- 烟囱 ----
  const chTex = stoneTexture(rand);
  const chimney = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 1.5, 0.46),
    new THREE.MeshStandardMaterial({ map: chTex, bumpMap: chTex, bumpScale: 1.6, roughness: 0.95 })
  );
  const chX = 0.82;
  const chBaseY = WALL_H + (hs - chX) * Math.tan(pitch) - 0.1;
  chimney.position.set(chX, chBaseY + 0.75, -0.25);
  const chCap = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.12, 0.56), snowMat);
  chCap.position.set(chX, chBaseY + 1.52, -0.25);
  group.add(chimney, chCap);

  // ---- 窗户与门 ----
  const winTex = windowTexture();
  const glassMat = new THREE.MeshBasicMaterial({
    map: winTex, color: new THREE.Color(1.5, 1.3, 1.1), fog: false, toneMapped: false,
  });
  const addWindow = (x, y, w, h, onSide = false) => {
    const g = new THREE.Group();
    const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, h + 0.14, 0.07), darkWood);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glassMat);
    glass.position.z = 0.04;
    const sill = new THREE.Mesh(new THREE.BoxGeometry(w + 0.22, 0.05, 0.14), snowMat);
    sill.position.set(0, -(h / 2 + 0.09), 0.05);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture(128), color: '#ff9a40', transparent: true, opacity: 0.4,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    halo.scale.set(w * 3.4, h * 3.0, 1);
    halo.position.z = 0.25;
    g.add(frame, glass, sill, halo);
    if (onSide) {
      g.rotation.y = Math.PI / 2;
      g.position.set(WALL_W / 2 + 0.035, y, x);
    } else {
      g.position.set(x, y, WALL_D / 2 + 0.035);
    }
    group.add(g);
  };
  addWindow(-0.95, 1.0, 0.56, 0.72);
  addWindow(0.95, 1.0, 0.56, 0.72);
  addWindow(0.0, 1.0, 0.56, 0.72, true); // 侧面

  // 门
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.2, 0.07), darkWood);
  door.position.set(0, 0.6, WALL_D / 2 + 0.035);
  const doorGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.26), glassMat);
  doorGlass.position.set(0, 0.92, WALL_D / 2 + 0.08);
  group.add(door, doorGlass);

  // 门口台阶 + 檐下灯笼
  const step = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.12, 0.45), snowMat);
  step.position.set(0, 0.04, WALL_D / 2 + 0.3);
  group.add(step);
  const lantern = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture(128), color: '#ffc070', transparent: true, opacity: 0.9,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  lantern.scale.setScalar(0.55);
  lantern.position.set(0.5, 1.5, WALL_D / 2 + 0.18);
  group.add(lantern);

  // ---- 雪地上的暖光 ----
  const pool = new THREE.Mesh(
    new THREE.PlaneGeometry(6.4, 4.6),
    new THREE.MeshBasicMaterial({
      map: lightPoolTexture(), transparent: true, opacity: 0.55,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    })
  );
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(0, 0.06, WALL_D / 2 + 1.9);
  group.add(pool);

  const light = new THREE.PointLight('#ff9d3c', 7, 9, 1.8);
  light.position.set(0, 1.1, WALL_D / 2 + 1.4);
  group.add(light);

  // ---- 炊烟 ----
  const smokeTex = glowTexture(128);
  const SMOKE = 16;
  const smoke = [];
  for (let i = 0; i < SMOKE; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({
      map: smokeTex, color: '#9fb0d8', transparent: true, opacity: 0,
      depthWrite: false,
    }));
    smoke.push(s);
    group.add(s);
  }
  const smokeBase = new THREE.Vector3(chX, chBaseY + 1.62, -0.25);

  return {
    group,
    update(dt, t) {
      for (let i = 0; i < SMOKE; i++) {
        const u = (t * 0.09 + i / SMOKE) % 1;
        const s = smoke[i];
        s.position.set(
          smokeBase.x - u * 1.9 + Math.sin(u * 7 + i) * 0.09,
          smokeBase.y + u * 3.0,
          smokeBase.z + Math.cos(u * 5 + i * 2) * 0.08
        );
        s.scale.setScalar(0.28 + u * 1.5);
        s.material.opacity = 0.26 * Math.sin(u * Math.PI) * (1 - u * 0.4);
      }
      light.intensity = 7 + Math.sin(t * 7.3) * 0.25 + Math.sin(t * 3.1) * 0.2; // 烛火般轻微闪动
    },
  };
}
