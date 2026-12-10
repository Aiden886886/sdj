// ============================================================
//  左侧代码墙显示的文字。可以随意替换成你自己的代码。
//  （注意：为了符合"不出现人名和时间"的要求，这里刻意避开了
//   人名、日期、时钟类的词。）
// ============================================================
export const CODE_TEXT = String.raw`
// ✦ winter lights — build the tree, hang the ornaments, let it snow ✦
import { Scene, Group, Color, Vector3, Mesh, SphereGeometry } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';

const palette = { gold: '#ffd36b', ruby: '#e0232d', frost: '#9fd8ff', pine: '#0f5a3a', amber: '#ffb347' };
const settings = { layers: 15, spread: 2.7, glow: 0.75, spin: 0.14, flakes: 4200, wind: 0.22 };

function buildTree(layers = settings.layers, spread = settings.spread) {
  const tree = new Group();
  for (let i = 0; i < layers; i++) {
    const ratio = i / (layers - 1);
    const radius = spread * Math.pow(1 - ratio, 0.95);
    const branch = makeBranch(radius, ratio * 8.1, 14 + Math.round(32 * (radius / spread)));
    branch.rotation.y = i * 0.618 * Math.PI;
    tree.add(branch);
  }
  tree.userData.height = 8.8;
  return tree;
}

const hang = (tree, list) => {
  list.forEach((item, index) => {
    const ball = new Ornament(item.color, 0.11 + (index % 7) * 0.006, item.slot);
    ball.position.copy(item.slot);
    tree.add(ball);
  });
  return tree.children.length;
};

class Ornament extends Mesh {
  constructor(color, size, slot) {
    super(new SphereGeometry(size, 28, 20), makeGlass(new Color(color), { clearcoat: 1, metalness: 0.7 }));
    this.swing = Math.random() * Math.PI * 2;
    this.slot = slot.clone();
  }

  update(frame) {
    this.swing += 0.02;
    const sway = Math.sin(this.swing + frame * 0.01);
    this.position.y = this.slot.y + sway * 0.012;
    return this.scale.setScalar(1 + sway * 0.04);
  }
}

async function loadLights(url, fallback = []) {
  const reply = await fetch(url, { cache: 'force-cache' });
  if (!reply.ok) return fallback;
  const data = await reply.json();
  return data.map((row) => ({ color: row.color ?? palette.gold, slot: new Vector3(row.x, row.y, row.z) }));
}

function spiral(turns, height, radius, steps = 240) {
  const points = [];
  for (let step = 0; step <= steps; step++) {
    const s = step / steps;
    const angle = s * turns * Math.PI * 2;
    const r = radius * (1 - s) + 0.35 * Math.sin(s * Math.PI * 3);
    points.push(new Vector3(Math.cos(angle) * r, s * height, Math.sin(angle) * r));
  }
  return points;
}

const snow = { count: settings.flakes, fall: 0.55, wind: settings.wind };

function drift(flake, frame) {
  flake.y -= snow.fall * 0.016 * (0.65 + flake.seed * 0.7);
  flake.x += Math.sin(frame * 0.02 + flake.seed * 40) * snow.wind * 0.01;
  if (flake.y < -5) flake.y = 11;
  return flake;
}

export function render(scene, camera, frame) {
  tree.rotation.y += settings.spin * 0.016;
  star.scale.setScalar(1 + Math.sin(frame * 0.04) * 0.06 + Math.sin(frame * 0.11) * 0.025);
  flakes.forEach((flake) => drift(flake, frame));
  ornaments.forEach((ball) => ball.update(frame));
  composer.render();
  return requestAnimationFrame((next) => render(scene, camera, next));
}

const glowOf = (color, gain = 1.4) => new Color(color).multiplyScalar(gain);

const gifts = [
  { w: 0.95, h: 0.75, d: 0.85, wrap: 'ruby',  ribbon: palette.gold, bow: true },
  { w: 0.68, h: 0.55, d: 0.68, wrap: 'cream', ribbon: palette.ruby, bow: true },
  { w: 1.2,  h: 0.92, d: 1.05, wrap: 'ruby',  ribbon: palette.gold, bow: true },
  { w: 0.82, h: 0.66, d: 0.82, wrap: 'frost', ribbon: '#e3ebf8',    bow: false },
];

for (const gift of gifts) {
  const box = placeGift(gift, { radius: 2.4 + Math.random() * 1.0, snowCap: Math.random() < 0.6 });
  box.rotation.y = Math.random() * Math.PI;
  scene.add(box);
}

function mix(a, b, t) {
  return a + (b - a) * Math.min(1, Math.max(0, t));
}

function ease(t) {
  return t * t * (3 - 2 * t);
}

const sparkle = (value, phase) => {
  const wave = 0.5 + 0.5 * Math.sin(value * 3.1 + phase);
  return mix(0.35, 1.0, ease(wave));
};

const bloomPass = { strength: 0.75, radius: 0.6, threshold: 0.62, enabled: true };
const reflect = (view, normal) => view.clone().sub(normal.clone().multiplyScalar(2 * view.dot(normal)));

export default buildTree;
`;
