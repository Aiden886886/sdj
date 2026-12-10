import * as THREE from 'three';
import { mulberry32 } from './utils.js';

// 所有贴图都由 Canvas 现场绘制，不依赖任何外部图片文件。

function makeCanvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function toTexture(canvas, srgb = false) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

// 柔和圆形光晕（灯泡、光斑、星星光环通用）
export function glowTexture(size = 128) {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0.0, 'rgba(255,255,255,1)');
  g.addColorStop(0.15, 'rgba(255,255,255,0.65)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.16)');
  g.addColorStop(1.0, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return toTexture(c);
}

// 树顶星星的十字星芒
export function starBurstTexture(size = 512) {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d');
  const h = size / 2;
  ctx.translate(h, h);
  ctx.globalCompositeOperation = 'lighter';

  // 中心光晕
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, h * 0.55);
  g.addColorStop(0, 'rgba(255,245,215,1)');
  g.addColorStop(0.2, 'rgba(255,214,140,0.55)');
  g.addColorStop(1, 'rgba(255,190,90,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, h * 0.55, 0, Math.PI * 2);
  ctx.fill();

  // 光芒：每一条都是一根两头尖的细菱形，用渐变淡出
  const spike = (angle, len, width, alpha) => {
    ctx.save();
    ctx.rotate(angle);
    const lg = ctx.createLinearGradient(-len, 0, len, 0);
    lg.addColorStop(0.0, 'rgba(255,200,120,0)');
    lg.addColorStop(0.5, `rgba(255,236,190,${alpha})`);
    lg.addColorStop(1.0, 'rgba(255,200,120,0)');
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.moveTo(-len, 0);
    ctx.quadraticCurveTo(0, -width, len, 0);
    ctx.quadraticCurveTo(0, width, -len, 0);
    ctx.fill();
    ctx.restore();
  };
  spike(0, h * 0.98, h * 0.05, 1);
  spike(Math.PI / 2, h * 0.98, h * 0.05, 1);
  spike(Math.PI / 4, h * 0.55, h * 0.03, 0.7);
  spike(-Math.PI / 4, h * 0.55, h * 0.03, 0.7);
  spike(Math.PI / 8, h * 0.4, h * 0.02, 0.4);
  spike(-Math.PI / 8, h * 0.4, h * 0.02, 0.4);
  spike((3 * Math.PI) / 8, h * 0.4, h * 0.02, 0.4);
  spike((-3 * Math.PI) / 8, h * 0.4, h * 0.02, 0.4);
  return toTexture(c);
}

// 六角雪花（大雪花贴图）
export function snowflakeTexture(size = 128) {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d');
  const h = size / 2;
  ctx.translate(h, h);

  // 柔光底
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, h * 0.8);
  g.addColorStop(0, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.4, 'rgba(210,230,255,0.18)');
  g.addColorStop(1, 'rgba(200,225,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(-h, -h, size, size);

  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(190,220,255,1)';
  ctx.shadowBlur = size * 0.05;
  for (let i = 0; i < 6; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 3);
    ctx.lineWidth = size * 0.028;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -h * 0.82);
    ctx.stroke();
    ctx.lineWidth = size * 0.02;
    for (const [pos, len] of [[0.34, 0.2], [0.58, 0.15]]) {
      const y = -h * pos;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(h * len, y - h * len);
      ctx.moveTo(0, y);
      ctx.lineTo(-h * len, y - h * len);
      ctx.stroke();
    }
    ctx.restore();
  }
  return toTexture(c);
}

// 礼物盒包装纸花纹
export function giftTexture(kind, base, accent, seed = 1) {
  const rand = mulberry32(seed);
  const size = 256;
  const c = makeCanvas(size);
  const ctx = c.getContext('2d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = accent;
  ctx.fillStyle = accent;

  if (kind === 'dots') {
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        ctx.beginPath();
        ctx.arc(x * 32 + (y % 2 ? 16 : 0) + 8, y * 32 + 16, 6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (kind === 'stripes') {
    ctx.globalAlpha = 0.9;
    ctx.lineWidth = 11;
    for (let i = -size; i < size * 2; i += 36) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i - size, size);
      ctx.stroke();
    }
  } else if (kind === 'trees') {
    for (let i = 0; i < 20; i++) {
      const x = rand() * size, y = rand() * size, s = 10 + rand() * 8;
      ctx.beginPath();
      ctx.moveTo(x, y - s);
      ctx.lineTo(x + s * 0.7, y + s * 0.6);
      ctx.lineTo(x - s * 0.7, y + s * 0.6);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    // snowflakes
    ctx.lineCap = 'round';
    for (let i = 0; i < 22; i++) {
      const x = rand() * size, y = rand() * size, s = 7 + rand() * 11;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rand() * 3);
      ctx.lineWidth = 1.8;
      for (let k = 0; k < 6; k++) {
        ctx.rotate(Math.PI / 3);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -s);
        ctx.moveTo(0, -s * 0.55);
        ctx.lineTo(s * 0.3, -s * 0.8);
        ctx.moveTo(0, -s * 0.55);
        ctx.lineTo(-s * 0.3, -s * 0.8);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
  const t = toTexture(c, true);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
