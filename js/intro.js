// ============================================================
//  开场页
//  1. 黑色背景 + 许多彩色彗星从右上角缓缓划向左下角（《你的名字》风格）
//  2. 点击按钮 → 一颗更大的彗星沿右上→左下的对角线快速划过，
//     画面沿彗星轨迹被"撕开"，向左上、右下两侧滑开，露出圣诞树主界面
// ============================================================

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------
//  彗星的画法：尾巴是预先画好的"柔和光带"贴图（中心一条细亮的热线，
//  两侧按高斯分布渐隐，越往后越宽越淡），不是硬边的三角形，所以看起来更真实
// ------------------------------------------------------------
function hsl(h, s, l) {
  h = (((h % 360) + 360) % 360) / 360;
  s /= 100;
  l /= 100;
  const f = (n) => {
    const k = (n + h * 12) % 12;
    const a = s * Math.min(l, 1 - l);
    return l - a * Math.max(-1, Math.min(k - 3, Math.min(9 - k, 1)));
  };
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
function rampAt(stops, u) {
  for (let i = 1; i < stops.length; i++) {
    if (u <= stops[i][0]) {
      const [u0, c0] = stops[i - 1];
      const [u1, c1] = stops[i];
      return mixc(c0, c1, (u - u0) / Math.max(1e-6, u1 - u0));
    }
  }
  return stops[stops.length - 1][1];
}
// 色带：头部白热 → 主色 → 尾端偏色
const hueStops = (h, h2) => [
  [0, [255, 252, 242]],
  [0.05, hsl(h, 70, 90)],
  [0.2, hsl(h, 100, 72)],
  [0.55, hsl(h2, 95, 60)],
  [1, hsl(h2 + (h2 - h) * 0.4, 90, 48)],
];
// 彗星的几种配色（主色相, 尾端色相）：冰蓝、薄荷、玫瑰紫、琥珀、紫罗兰、天蓝、粉橙
const FAMILIES = [[190, 222], [155, 182], [335, 285], [38, 12], [265, 235], [205, 240], [350, 22]];
const FAM_RGB = FAMILIES.map(([h]) => hsl(h, 100, 78));

function makeTailSprite(stops, { len = 720, wid = 96, fall = 4.0, sigma0 = 0.07, sigma1 = 0.2, core = 0.95 } = {}) {
  const pad = Math.round(len * 0.05);               // 头部前方留一点，让起端平滑收尾
  const c = document.createElement('canvas');
  c.width = len;
  c.height = wid;
  const x = c.getContext('2d');
  const img = x.createImageData(len, wid);
  const data = img.data;
  const half = (wid - 1) / 2;
  for (let px = 0; px < len; px++) {
    const u = Math.max(0, (px - pad) / (len - 1 - pad));          // 0=头 → 1=尾端
    const lead = px < pad ? Math.pow(px / pad, 1.6) : 1;
    const along = 1.0 * Math.exp(-fall * u) + 0.4 * Math.pow(1 - u, 2.2); // 头部亮，后面拖一条淡淡的长尾
    const sig = sigma0 + sigma1 * u;                               // 尾巴越往后越宽
    const col = rampAt(stops, u);
    const coreFall = Math.exp(-u * 7);
    for (let py = 0; py < wid; py++) {
      const v = (py - half) / half;
      const body = Math.exp(-0.5 * (v / sig) * (v / sig)) * along;
      const cr = Math.exp(-0.5 * (v / 0.026) * (v / 0.026)) * coreFall * core;  // 中心细亮线
      const a = Math.min(1, body * 1.05 + cr) * lead;
      const w = cr / (body * 1.05 + cr + 1e-6);                                  // 中心偏白
      const i = (py * len + px) * 4;
      data[i] = col[0] * (1 - w) + 255 * w;
      data[i + 1] = col[1] * (1 - w) + 255 * w;
      data[i + 2] = col[2] * (1 - w) + 255 * w;
      data[i + 3] = a * 255;
    }
  }
  x.putImageData(img, 0, 0);
  c.pad = pad;
  return c;
}

let TAILS = null;
const getTails = () => TAILS || (TAILS = FAMILIES.map(([h, h2]) => makeTailSprite(hueStops(h, h2))));
let SPECIAL = null;
function getSpecial() {
  if (SPECIAL) return SPECIAL;
  const big = { len: 1100, wid: 128, fall: 2.3, sigma0: 0.08, sigma1: 0.22 };
  SPECIAL = {
    rainbow: makeTailSprite(
      [
        [0, [255, 255, 255]], [0.05, [255, 246, 205]], [0.2, [255, 185, 225]],
        [0.45, [170, 210, 255]], [0.75, [130, 170, 255]], [1, [120, 130, 255]],
      ],
      big
    ),
    teal: makeTailSprite(hueStops(165, 195), big),
    amber: makeTailSprite(hueStops(35, 350), big),
    violet: makeTailSprite(hueStops(265, 300), big),
  };
  return SPECIAL;
}

// 沿 (dx,dy) 行进、尾巴拖在身后：把贴图旋转并拉伸到 len × widthPx
function drawTail(c, sprite, x, y, dx, dy, len, widthPx, alpha) {
  if (alpha <= 0.003) return;
  const sx = len / (sprite.width - sprite.pad);
  c.save();
  c.translate(x, y);
  c.rotate(Math.atan2(-dy, -dx));
  c.globalAlpha = alpha;
  c.drawImage(sprite, -sprite.pad * sx, -widthPx / 2, sprite.width * sx, widthPx);
  c.restore();
}

// 头部：小而亮的光核 + 很收敛的光晕（不再是大块彩色光斑）
function drawHead(c, x, y, size, rgb, alpha) {
  const r = size * 7;
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(255,255,255,${alpha})`);
  g.addColorStop(0.16, `rgba(255,250,236,${0.8 * alpha})`);
  g.addColorStop(0.4, `rgba(${rgb[0] | 0},${rgb[1] | 0},${rgb[2] | 0},${0.26 * alpha})`);
  g.addColorStop(1, `rgba(${rgb[0] | 0},${rgb[1] | 0},${rgb[2] | 0},0)`);
  c.fillStyle = g;
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fill();
}

export function initIntro({ worldReady, onClick, onTear, onDone, manual = false }) {
  const root = document.getElementById('intro');
  const canvas = document.getElementById('intro-canvas');
  const btn = document.getElementById('start-btn');
  const loader = document.getElementById('intro-loader');
  const ctx = canvas.getContext('2d');
  const field = document.createElement('canvas'); // 彗星背景先画在这里，撕裂时再切片贴到主画布
  const fctx = field.getContext('2d');

  let W = 0, H = 0, DPR = 1, S = 1, L = 1;
  let dx = -1, dy = 1;      // 对角线方向（右上 → 左下）的单位向量：所有彗星都沿这个方向飞
  let nx0 = -1, ny0 = -1;   // 垂直于它的单位向量
  let stars = [];
  let comets = [];
  let dust = [];            // 彗星留下的闪烁微粒
  let mode = 'idle';        // idle | tearing | done
  let raf = 0;
  let lastT = performance.now();
  let clock = 0;

  // ------------------------------------------------------------
  //  尺寸
  // ------------------------------------------------------------
  function resize() {
    const prevW = W, prevH = H;
    W = window.innerWidth;
    H = window.innerHeight;
    // 开场画布的像素总量设上限，4K 大屏上也能保持流畅
    DPR = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(3.0e6 / (W * H)));
    for (const c of [canvas, field]) {
      c.width = Math.round(W * DPR);
      c.height = Math.round(H * DPR);
    }
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    L = Math.hypot(W, H);
    dx = -W / L;
    dy = H / L;
    nx0 = -H / L;
    ny0 = -W / L;
    S = clamp(L / 1900, 0.5, 1.4);
    // 尺寸变化不大（比如手机地址栏收起）时不重建，避免画面跳变
    if (!comets.length || Math.abs(W / prevW - 1) > 0.15 || Math.abs(H / prevH - 1) > 0.15) {
      makeStars();
      makeComets();
    }
  }

  // ------------------------------------------------------------
  //  星星 & 彗星
  // ------------------------------------------------------------
  function makeStars() {
    const n = clamp(Math.round((W * H) / 8000), 80, 320);
    stars = Array.from({ length: n }, () => {
      const big = Math.random() < 0.07;
      return {
        x: Math.random() * W,
        y: Math.random() * H,
        r: (big ? 1.0 + Math.random() * 0.8 : 0.35 + Math.random() * 0.8) * Math.max(S, 0.7),
        a: big ? 0.85 : 0.2 + Math.random() * 0.55,
        ph: Math.random() * TAU,
        sp: 0.5 + Math.random() * 1.8,
        warm: Math.random() < 0.25,
        big,
      };
    });
  }

  // 生成一颗彗星。所有彗星的飞行方向完全一致（沿屏幕对角线 右上→左下），
  // 区别只在位置、远近（近的更大更快更亮更长）、颜色
  function spawn(c, preRoll) {
    const z = Math.pow(Math.random(), 1.35);          // 0=远 … 1=近
    c.z = z;
    c.speed = lerp(36, 118, z) * S * 1.3;             // 很慢，像在夜空里缓缓掠过
    c.len = lerp(170, 640, Math.pow(z, 0.85)) * S * 1.25 * (0.88 + Math.random() * 0.24);
    c.size = lerp(0.8, 2.1, z) * S * 1.3;
    c.alpha = lerp(0.65, 1, z);
    c.fam = Math.floor(Math.random() * FAMILIES.length);
    c.ph = Math.random() * TAU;
    c.emit = 0;
    // 垂直于对角线的偏移 o：决定走哪条平行航线。选一条确实会穿过屏幕、且穿过得足够长的
    let o = 0, at, sIn = null, sOut = null;
    for (let tries = 0; tries < 14; tries++) {
      o = (Math.random() * 2 - 1) * ((W * H) / L) * 0.94;
      at = (s) => [W + dx * s + nx0 * o, dy * s + ny0 * o];
      sIn = null;
      for (let s = -0.6 * L; s <= 1.7 * L; s += 18) {
        const [x, y] = at(s);
        if (x > -4 && x < W + 4 && y > -4 && y < H + 4) {
          if (sIn === null) sIn = s;
          sOut = s;
        }
      }
      if (sIn !== null && sOut - sIn > 0.3 * L) break;
    }
    if (sIn === null) { sIn = 0; sOut = L; }
    // 出生在刚好进入屏幕之前（尾巴还在屏幕外）；开场时则随机分布在航线上
    const s = preRoll ? lerp(sIn, sOut, Math.random()) : sIn - 40;
    const [hx, hy] = at(s);
    c.x = hx;
    c.y = hy;
    // 碎片：像电影里彗星裂成几块，各自拖着一条较短的尾巴；方向与本体完全一致
    const nf = Math.random() < 0.55 ? 1 + Math.floor(Math.random() * 2) : 0;
    c.frags = Array.from({ length: nf }, () => ({
      off: (Math.random() < 0.5 ? -1 : 1) * (8 + Math.random() * 26) * S * (0.5 + z),
      lag: (0.03 + Math.random() * 0.2) * c.len,
      lenMul: 0.35 + Math.random() * 0.4,
      sizeMul: 0.4 + Math.random() * 0.3,
      alpha: 0.45 + Math.random() * 0.3,
      fam: Math.random() < 0.6 ? c.fam : (c.fam + 1) % FAMILIES.length,
    }));
    return c;
  }

  function makeComets() {
    const n = clamp(Math.round((W * H) / 200000) + 6, 8, 13);
    comets = Array.from({ length: n }, () => spawn({}, true));
    dust = [];
  }

  function updateComets(dt) {
    for (const c of comets) {
      c.x += dx * c.speed * dt;
      c.y += dy * c.speed * dt;
      // 彗星经过的地方，在原地留下一串闪烁的微粒，慢慢熄灭
      if (c.x > -20 && c.x < W + 20 && c.y > -20 && c.y < H + 20) {
        c.emit += dt * (10 + 36 * c.z);
        while (c.emit >= 1 && dust.length < 900) {
          c.emit -= 1;
          const back = Math.random() * c.speed * dt;
          const spread = (Math.random() - 0.5) * c.size * 5;
          dust.push({
            x: c.x - dx * back + nx0 * spread,
            y: c.y - dy * back + ny0 * spread,
            vx: (Math.random() - 0.5) * 5 * S,
            vy: (Math.random() - 0.5) * 5 * S,
            life: 0.9 + Math.random() * 1.9,
            age: 0,
            r: (0.45 + Math.random() * 0.9) * S * (0.7 + c.z),
            fam: c.fam,
            ph: Math.random() * TAU,
            ember: Math.random() < 0.12,
          });
        }
      }
      c.emit = Math.min(c.emit, 3);
      // 尾巴完全离开屏幕后才重新生成，不会突然消失
      const tx = c.x - dx * c.len;
      const ty = c.y - dy * c.len;
      if (tx < -30 || ty > H + 30) spawn(c, false);
    }
    for (const p of dust) {
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    dust = dust.filter((p) => p.age < p.life);
  }

  function drawField(c, t) {
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
    c.fillStyle = '#000';
    c.fillRect(0, 0, W, H);

    // 星星
    for (const s of stars) {
      const tw = 0.6 + 0.4 * Math.sin(t * s.sp + s.ph);
      c.globalAlpha = s.a * tw;
      c.fillStyle = s.warm ? '#ffe3c8' : '#cfe0ff';
      c.beginPath();
      c.arc(s.x, s.y, s.r, 0, TAU);
      c.fill();
      if (s.big) {
        const g = c.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.r * 5);
        g.addColorStop(0, s.warm ? 'rgba(255,225,190,0.35)' : 'rgba(190,215,255,0.35)');
        g.addColorStop(1, 'rgba(190,215,255,0)');
        c.fillStyle = g;
        c.beginPath();
        c.arc(s.x, s.y, s.r * 5, 0, TAU);
        c.fill();
      }
    }
    c.globalAlpha = 1;

    // 彗星（叠加发光）：先画尾巴，再画头
    c.globalCompositeOperation = 'lighter';
    const tails = getTails();
    const order = comets.slice().sort((a, b) => a.z - b.z); // 远的先画
    for (const k of order) {
      const fl = 0.9 + 0.1 * Math.sin(t * 5.3 + k.ph);       // 轻微闪烁
      const wpx = k.size * 12;
      for (const f of k.frags) {
        const fx = k.x + nx0 * f.off - dx * f.lag;
        const fy = k.y + ny0 * f.off - dy * f.lag;
        drawTail(c, tails[f.fam], fx, fy, dx, dy, k.len * f.lenMul, wpx * f.sizeMul, k.alpha * f.alpha * fl);
      }
      drawTail(c, tails[k.fam], k.x, k.y, dx, dy, k.len, wpx, k.alpha * fl);
    }
    for (const k of order) {
      const fl = 0.9 + 0.1 * Math.sin(t * 5.3 + k.ph);
      for (const f of k.frags) {
        drawHead(c, k.x + nx0 * f.off - dx * f.lag, k.y + ny0 * f.off - dy * f.lag,
          k.size * f.sizeMul, FAM_RGB[f.fam], k.alpha * f.alpha * fl);
      }
      drawHead(c, k.x, k.y, k.size, FAM_RGB[k.fam], k.alpha * fl);
    }

    // 遗留的微粒
    for (const p of dust) {
      const k = 1 - p.age / p.life;
      const tw = 0.55 + 0.45 * Math.sin(t * 9 + p.ph);
      const a = k * k * tw * 0.9;
      const rgb = FAM_RGB[p.fam];
      c.fillStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a})`;
      c.beginPath();
      c.arc(p.x, p.y, p.r * (0.6 + 0.4 * k), 0, TAU);
      c.fill();
      if (p.ember) {
        const g = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 5);
        g.addColorStop(0, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${0.35 * k * tw})`);
        g.addColorStop(1, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0)`);
        c.fillStyle = g;
        c.beginPath();
        c.arc(p.x, p.y, p.r * 5, 0, TAU);
        c.fill();
      }
    }
    c.globalCompositeOperation = 'source-over';
  }

  // ------------------------------------------------------------
  //  待机循环
  // ------------------------------------------------------------
  function idleFrame(dt) {
    clock += dt;
    updateComets(dt);
    drawField(ctx, clock);
  }

  function loop(now) {
    const raw = (now - lastT) / 1000;
    lastT = now;
    if (mode === 'idle') idleFrame(Math.min(raw, 0.05));
    else if (mode === 'tearing') tearFrame(Math.min(raw, 0.25)); // 转场按真实时间推进，慢设备上也不会被拖长
    if (mode !== 'done') raf = requestAnimationFrame(loop);
  }

  // ------------------------------------------------------------
  //  撕裂转场
  // ------------------------------------------------------------
  const N_STRIPS = () => (W < 700 ? 24 : 36);
  let T = null; // 转场状态

  function setupTear() {
    const N = N_STRIPS();
    const Tc = clamp(0.95 + L / 4200, 1.0, 1.35);   // 彗星横穿屏幕的时长
    const e = (p) => 0.12 * p + 0.88 * p * p;        // 加速：起初可见，后段飞快
    const s0 = -0.14 * L, s1 = 1.14 * L;
    const cometS = (t) => lerp(s0, s1, e(clamp(t / Tc, 0, 1.2)));
    // 彗星到达沿对角线各位置的时间（解二次方程）
    const passTime = (s) => {
      const y = clamp((s - s0) / (s1 - s0), 0, 1);
      const p = (-0.12 + Math.sqrt(0.0144 + 3.52 * y)) / 1.76;
      return p * Tc;
    };
    const Ls = L / N;
    // 条带边界 b=0..N：彗星到达各边界的时间。相邻条带共用边界，保证撕开的纸面连续
    const bounds = [];
    let prev = -1;
    for (let b = 0; b <= N; b++) {
      const tp = Math.max(passTime(b * Ls) + (Math.random() - 0.5) * 0.006, prev + 0.0004);
      prev = tp;
      bounds.push({ tp, amp: 0.97 + Math.random() * 0.06 });
    }
    // 对角线到最远角的距离：滑开这么远，画面就完全离开了
    const D = ((W * H) / L) * 1.12 + 30;
    T = {
      N, Tc, Ls, D, bounds, cometS, t: 0, sparks: [],
      // 垂直于对角线的单位向量，指向左上一侧
      nx: -H / L, ny: -W / L,
      amp: 9 * S,
      done: false,
    };
  }

  // 沿对角线的坐标系：s 为沿线位置，o 为垂直偏移（正 = 左上一侧）
  const P = (s, o) => {
    return [W + dx * s + T.nx * o, 0 + dy * s + T.ny * o];
  };
  // 撕裂边缘的锯齿（A、B 两侧共用同一条，像撕开的纸）
  const jit = (s) =>
    T.amp * (0.6 * Math.sin(s * 0.045 + 1.3) + 0.4 * Math.sin(s * 0.11 + 4.2) + 0.25 * Math.sin(s * 0.27 + 0.5));
  const gap = (tau, amp) => (tau <= 0 ? 0 : T.D * amp * (1.4 * tau * tau + 0.15 * tau));

  function tearFrame(dt) {
    T.t += dt;
    clock += dt;
    updateComets(dt);
    drawField(fctx, clock);
    updateSparks(dt);
    renderTear();
    if (T.t > T.Tc + 1.15 && !T.done) finish();
  }

  function updateSparks(dt) {
    const sc = T.cometS(T.t);
    if (T.t < T.Tc && sc > 0 && sc < L) {
      const [hx, hy] = P(sc, 0);
      for (let i = 0; i < 6; i++) {
        const side = Math.random() < 0.5 ? -1 : 1;
        const sp = (40 + Math.random() * 160) * S;
        T.sparks.push({
          x: hx + T.nx * (Math.random() - 0.5) * 16,
          y: hy + T.ny * (Math.random() - 0.5) * 16,
          vx: -dx * sp * 0.6 + T.nx * side * sp * (0.3 + Math.random()),
          vy: -dy * sp * 0.6 + T.ny * side * sp * (0.3 + Math.random()),
          life: 0.5 + Math.random() * 0.7,
          age: 0,
          hue: 190 + Math.random() * 160,
          r: (0.8 + Math.random() * 2.2) * S,
        });
      }
    }
    for (const p of T.sparks) {
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.985;
      p.vy *= 0.985;
    }
    T.sparks = T.sparks.filter((p) => p.age < p.life);
  }

  function renderTear() {
    const { N, Ls, bounds, t } = T;
    const E = L * 1.1;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, W, H);

    // 彗星尚未到达的区域：原样画完整画面
    let kF = 0; // 第一个"还没被彗星经过"的边界
    while (kF <= N && bounds[kF].tp < t) kF++;
    if (kF <= N) {
      const sF = kF * Ls - 1;
      ctx.save();
      ctx.beginPath();
      const q = [P(sF, -E), P(L + 4, -E), P(L + 4, E), P(sF, E)];
      q.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(field, 0, 0, W, H);
      ctx.restore();
    }

    // 已被撕开的部分：左上一半、右下一半，沿垂直于对角线的方向向外滑开。
    // 每个条带内部做线性剪切（g 在条带两端取各自边界的值），相邻条带无缝衔接。
    const gB = bounds.map((bd) => gap(t - bd.tp, bd.amp));
    const P0d = W * dx;
    const glow = [];
    const last = Math.min(kF - 1, N - 1);
    for (let k = 0; k <= last; k++) {
      const g0 = gB[k], g1 = gB[k + 1];
      if (g0 >= T.D && g1 >= T.D) continue;
      const kk = (g1 - g0) / Ls;
      const kLs = k * Ls;
      const C = g0 - kk * (P0d + kLs);
      const s0 = kLs - 0.6, s1 = (k + 1) * Ls + 0.9, sm = (s0 + s1) / 2;
      const j0 = jit(s0), jm = jit(sm), j1 = jit(s1);
      for (const sg of [1, -1]) {
        ctx.save();
        ctx.transform(
          1 + sg * kk * T.nx * dx, sg * kk * T.ny * dx,
          sg * kk * T.nx * dy, 1 + sg * kk * T.ny * dy,
          sg * T.nx * C, sg * T.ny * C
        );
        ctx.beginPath();
        const pts = [P(s0, j0), P(sm, jm), P(s1, j1), P(s1, E * sg), P(s0, E * sg)];
        pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.closePath();
        ctx.clip();
        ctx.drawImage(field, 0, 0, W, H);
        ctx.restore();
      }
      glow.push({
        s0, sm, s1, j0, jm, j1,
        gs0: g0 + kk * (s0 - kLs), gsm: g0 + kk * (sm - kLs), gs1: g0 + kk * (s1 - kLs),
        tau: t - bounds[k].tp,
      });
    }

    // 撕裂边缘的光
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineJoin = 'round';
    for (const e of glow) {
      const a = Math.exp(-e.tau * 2.3);
      if (a < 0.02 || e.gs0 <= 0 && e.gs1 <= 0) continue;
      const hue = 200 + 140 * clamp(e.sm / L, 0, 1);
      for (const sg of [1, -1]) {
        const pts = [
          [...P(e.s0, e.j0), e.gs0],
          [...P(e.sm, e.jm), e.gsm],
          [...P(e.s1, e.j1), e.gs1],
        ];
        for (const [w, al] of [[22 * S, 0.06], [8 * S, 0.2], [2.4 * S, 0.9]]) {
          ctx.strokeStyle = `hsla(${hue},100%,${w < 4 ? 92 : 75}%,${al * a})`;
          ctx.lineWidth = w;
          ctx.beginPath();
          pts.forEach(([x, y, g], i) => {
            const px = x + T.nx * g * sg, py = y + T.ny * g * sg;
            if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
          });
          ctx.stroke();
        }
      }
    }

    // 火花
    for (const p of T.sparks) {
      const k = 1 - p.age / p.life;
      ctx.fillStyle = `hsla(${p.hue},100%,80%,${0.9 * k})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (0.5 + k), 0, TAU);
      ctx.fill();
    }

    // 主角：那颗特别的彗星（彩虹尾 + 分裂的几条细尾，方向与撕裂线一致）
    if (t < T.Tc * 1.02) {
      const sC = T.cometS(t);
      if (sC > -0.1 * L && sC < 1.12 * L) {
        const [hx, hy] = P(sC, 0);
        const grow = clamp(t / (T.Tc * 0.3), 0, 1);
        const len = L * (0.2 + 0.42 * grow);
        const size = 5.5 * S;
        const sp = getSpecial();
        const frag = [
          { off: 13, lag: 0.05, lm: 0.72, sm: 0.5, sprite: sp.teal },
          { off: -19, lag: 0.09, lm: 0.88, sm: 0.45, sprite: sp.amber },
          { off: 30, lag: 0.16, lm: 0.56, sm: 0.36, sprite: sp.violet },
        ];
        for (const f of frag) {
          const x = hx + T.nx * f.off * S - dx * f.lag * len;
          const y = hy + T.ny * f.off * S - dy * f.lag * len;
          drawTail(ctx, f.sprite, x, y, dx, dy, len * f.lm, size * 10 * f.sm, 0.85);
          drawHead(ctx, x, y, size * f.sm * 1.4, [255, 240, 220], 0.9);
        }
        drawTail(ctx, sp.rainbow, hx, hy, dx, dy, len, size * 13, 1);
        drawHead(ctx, hx, hy, size * 1.7, [255, 238, 210], 1);
        // 柔和的十字星芒
        const gl = size * 13;
        for (const [ax, ay] of [[1, 0], [0, 1]]) {
          const g = ctx.createLinearGradient(hx - ax * gl, hy - ay * gl, hx + ax * gl, hy + ay * gl);
          g.addColorStop(0, 'rgba(255,255,255,0)');
          g.addColorStop(0.5, 'rgba(255,255,255,0.8)');
          g.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.strokeStyle = g;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(hx - ax * gl, hy - ay * gl);
          ctx.lineTo(hx + ax * gl, hy + ay * gl);
          ctx.stroke();
        }
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  function startTear() {
    setupTear();
    mode = 'tearing';
    root.classList.add('tearing'); // 取消黑色底，露出下面的 3D 场景
    onTear && onTear();
  }

  function finish() {
    T.done = true;
    mode = 'done';
    cancelAnimationFrame(raf);
    root.classList.add('gone');
    window.removeEventListener('resize', onResize);
    setTimeout(() => root.remove(), 50);
    onDone && onDone();
  }

  // ------------------------------------------------------------
  //  按钮
  // ------------------------------------------------------------
  let busy = false;
  btn.addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    onClick && onClick();             // 必须在点击事件里同步调用，浏览器才允许播放音乐
    btn.classList.add('leaving');
    btn.disabled = true;

    let ready = false;
    worldReady.then(() => (ready = true), () => {});
    await sleep(160);
    if (!ready) {
      loader.classList.add('on');     // 场景还在加载：显示一个小圆环
    }
    try {
      await worldReady;
    } catch (_) {
      loader.classList.remove('on');
      return;
    }
    loader.classList.remove('on');
    await sleep(120);
    startTear();
  });

  // ------------------------------------------------------------
  //  启动
  // ------------------------------------------------------------
  function onResize() {
    if (mode === 'idle') {
      resize();
      drawField(ctx, clock);
    }
  }
  window.addEventListener('resize', onResize);
  resize();

  if (manual) {
    // 开发调试：外部逐帧控制
    window.__intro = {
      idle(seconds) {
        for (let t = 0; t < seconds; t += 1 / 30) idleFrame(1 / 30);
        return canvas.toDataURL('image/png');
      },
      tear(seconds) {
        if (mode !== 'tearing') {
          setupTear();
          mode = 'tearing';
          root.classList.add('tearing');
        }
        while (T.t < seconds) {
          T.t += 1 / 60;
          clock += 1 / 60;
          updateComets(1 / 60);
          updateSparks(1 / 60);
        }
        drawField(fctx, clock);
        renderTear();
        return canvas.toDataURL('image/png');
      },
    };
    idleFrame(0);
  } else {
    raf = requestAnimationFrame((n) => { lastT = n; loop(n); });
  }
}
