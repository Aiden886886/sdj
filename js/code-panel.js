import * as THREE from 'three';
import { CONFIG } from './config.js';
import { CODE_TEXT } from './code-text.js';
import { worldAtDepth } from './utils.js';

// ---------- 简易语法高亮 ----------
const COLORS = {
  kw: '#ff7ad9',   // 关键字：粉紫
  fn: '#5ee6ff',   // 函数名：青
  str: '#ffe27a',  // 字符串：暖黄
  num: '#ffa657',  // 数字：橙
  com: '#6f8ad8',  // 注释：蓝灰
  pun: '#bcd0ff',  // 标点：淡蓝
  id: '#e8f1ff',   // 普通标识符：近白
  cls: '#7bf0c0',  // 类名：薄荷绿
  prop: '#9fc2ff', // 属性：浅蓝
};

const KEYWORDS = new Set([
  'const', 'let', 'var', 'function', 'return', 'if', 'else', 'for', 'while',
  'new', 'class', 'import', 'from', 'export', 'default', 'async', 'await',
  'throw', 'of', 'in', 'extends', 'this', 'true', 'false', 'null', 'undefined',
]);

const TOKEN_RE =
  /(\/\/.*$)|('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_$][\w$]*)|(\s+)|([^\sA-Za-z0-9_$])/gu;

function tokenize(line) {
  const out = [];
  let m;
  let prev = '';
  TOKEN_RE.lastIndex = 0;
  while ((m = TOKEN_RE.exec(line))) {
    const text = m[0];
    let type = 'pun';
    if (m[1]) type = 'com';
    else if (m[2]) type = 'str';
    else if (m[3]) type = 'num';
    else if (m[4]) {
      const rest = line.slice(TOKEN_RE.lastIndex).trimStart();
      if (KEYWORDS.has(text)) type = 'kw';
      else if (prev === '.') type = rest[0] === '(' ? 'fn' : 'prop';
      else if (rest[0] === '(') type = 'fn';
      else if (/^[A-Z]/.test(text)) type = 'cls';
      else type = 'id';
    } else if (m[5]) type = 'ws';
    out.push({ text, type });
    if (type !== 'ws') prev = text;
  }
  return out;
}

const FONT_STACK =
  '"JetBrains Mono","Fira Code","SF Mono",Consolas,Menlo,"DejaVu Sans Mono","Liberation Mono",monospace';

function buildTexture(renderer) {
  const { texWidth: W, lineHeight: LH, fontSize: FS } = CONFIG.code;
  let lines = CODE_TEXT.replace(/^\n/, '').split('\n');
  // 行数太少时重复，保证滚动循环看不出重复感
  while (lines.length < 64) lines = lines.concat('', lines);
  lines.push('', '');
  const rows = lines.length;
  const H = rows * LH;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.font = `${FS}px ${FONT_STACK}`;
  ctx.textBaseline = 'alphabetic';
  const charW = ctx.measureText('M').width;

  lines.forEach((line, i) => {
    const y = i * LH + LH * 0.74;
    let x = 52;
    for (const tk of tokenize(line)) {
      const w = tk.text.length * charW; // 等宽排版，避免字体回退造成错位
      if (tk.type !== 'ws') {
        const color = COLORS[tk.type];
        const alpha = tk.type === 'com' ? 0.8 : 1;
        ctx.globalAlpha = alpha;
        // 先画一层辉光
        ctx.shadowColor = color;
        ctx.shadowBlur = FS * 0.55;
        ctx.fillStyle = color;
        ctx.fillText(tk.text, x, y);
        // 再画一层清晰的字形（略偏白，提高可读性）
        ctx.shadowBlur = 0;
        ctx.fillStyle = color;
        ctx.fillText(tk.text, x, y);
      }
      x += w;
    }
  });
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  tex.needsUpdate = true;
  return { tex, rows };
}

// ---------- 着色器 ----------
const VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorld;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const FRAG = /* glsl */ `
  uniform sampler2D map;
  uniform float uScroll, uRepeatY, uTime, uFloorY, uIntensity, uRows;
  uniform float uFadeStart, uFadeEnd, uSweepY;
  varying vec2 vUv;
  varying vec3 vWorld;

  float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }

  void main() {
    if (vWorld.y < uFloorY) discard;               // 不穿透冰面

    vec2 uv = vec2(vUv.x, vUv.y * uRepeatY + uScroll);
    vec4 t = texture2D(map, uv);

    float row = floor(uv.y * uRows);
    float flick = 0.80 + 0.20 * sin(uTime * (0.7 + hash(row) * 1.8) + hash(row + 7.0) * 6.2831);

    // 从左到右渐隐
    float fade = 1.0 - smoothstep(uFadeStart, uFadeEnd, vUv.x);
    fade = pow(fade, 1.35);

    // 一道缓慢扫过的高亮带
    float s = (vWorld.y - uSweepY) * 0.45;
    float sweep = exp(-s * s);

    vec3 rgb = t.rgb * t.a * flick * (1.0 + sweep * 0.8) * uIntensity * fade;
    float backdrop = 0.42 * fade;                  // 压暗背后的天空，让文字更清楚
    gl_FragColor = vec4(rgb, backdrop);            // 预乘 alpha
  }
`;

export function createCodePanel(renderer) {
  const { tex, rows } = buildTexture(renderer);
  const cfg = CONFIG.code;

  const W = 24;
  const H = 40;
  const rowWorld = (cfg.lineHeight / cfg.texWidth) * W;
  const repeatY = H / (rowWorld * rows);

  const uniforms = {
    map: { value: tex },
    uScroll: { value: 0 },
    uRepeatY: { value: repeatY },
    uTime: { value: 0 },
    uFloorY: { value: CONFIG.floorY },
    uIntensity: { value: cfg.intensity },
    uRows: { value: rows },
    uFadeStart: { value: cfg.fadeStart },
    uFadeEnd: { value: cfg.fadeEnd },
    uSweepY: { value: 0 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const geometry = new THREE.PlaneGeometry(W, H);
  geometry.translate(W / 2, 0, 0); // 以左边缘为旋转枢轴

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;

  const group = new THREE.Group();
  group.rotation.order = 'ZYX';
  group.rotation.set(cfg.pitch, cfg.yaw, cfg.roll);
  group.add(mesh);

  let scrollPos = 0;

  return {
    group,
    // 根据镜头和屏幕比例摆放：左边缘贴着屏幕左侧，并按比例缩放
    layout(camera, aspect) {
      const z = -5;
      const left = worldAtDepth(camera, -1.18, 0.0, z);
      const right = worldAtDepth(camera, 1.0, 0.0, z);
      const visW = right.x - left.x;
      const frac = aspect > 1.25 ? 0.5 : aspect > 0.9 ? 0.72 : 1.0;
      const target = visW * frac;
      let k = target / (cfg.fadeEnd * W * Math.cos(cfg.yaw) * 0.8);
      k = Math.max(0.7, k);
      group.scale.setScalar(k);
      group.position.set(left.x, left.y + 0.5, z);
      uniforms.uIntensity.value = cfg.intensity * (aspect < 1 ? 0.6 : 1);
    },
    update(dt, t) {
      scrollPos += (cfg.direction * cfg.scrollSpeed * dt) / rows;
      scrollPos %= 1;
      uniforms.uScroll.value = scrollPos;
      uniforms.uTime.value = t;
      uniforms.uSweepY.value = -4 + 12 * ((t * 0.07) % 1);
    },
  };
}
