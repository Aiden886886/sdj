import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { CONFIG } from './config.js';
import { shared, smoothstep, lerp, clamp, worldAtDepth } from './utils.js';
import { createCodePanel } from './code-panel.js';
import { createTree } from './tree.js';
import { createSnow } from './snow.js';
import {
  createSky, createStars, createIce, createLandscape,
  createBokeh, createAura, createLights,
} from './scenery.js';

// ------------------------------------------------------------
//  创建 3D 世界。返回 { start }：start() 之前只渲染预热帧，不耗电。
// ------------------------------------------------------------
export async function createWorld(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,            // 抗锯齿交给 composer 的多重采样渲染目标
    powerPreference: 'high-performance',
  });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = CONFIG.exposure;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2('#0a1a55', 0.016);

  const camera = new THREE.PerspectiveCamera(CONFIG.camera.fov, 1, 0.1, 900);
  const tanHalf = Math.tan(THREE.MathUtils.degToRad(CONFIG.camera.fov / 2));

  // ---------- 环境反射贴图（玻璃球、金属的反光）----------
  (function buildEnvironment() {
    const env = new THREE.Scene();
    const geo = new THREE.SphereGeometry(10, 32, 16);
    const pos = geo.attributes.position;
    const top = new THREE.Color('#223a8a');
    const bot = new THREE.Color('#150b36');
    const cols = [];
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      c.copy(bot).lerp(top, (pos.getY(i) / 10 + 1) / 2);
      cols.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    env.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    const spot = (hex, gain, x, y, z, r) => {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(r, 16, 8),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(gain) })
      );
      m.position.set(x, y, z);
      env.add(m);
    };
    spot('#ffb35a', 8, -4, 2, 6, 1.6);
    spot('#ffe2a0', 9, 5, 4, 4, 1.2);
    spot('#7fb2ff', 5, -6, 7, -2, 2.0);
    spot('#ff5fd6', 4, 8, 1, -5, 1.8);
    spot('#ffffff', 6, 0, 9, 2, 1.4);
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(env, 0.02).texture;
    scene.environmentIntensity = 0.75;
    pmrem.dispose();
  })();

  // ---------- 搭建场景 ----------
  const sky = createSky();
  scene.add(sky, createStars(), createLights());

  const landscape = createLandscape();
  scene.add(landscape.group);

  const tree = createTree();
  scene.add(tree.root);

  const aura = createAura();
  scene.add(aura, createBokeh());

  const codePanel = createCodePanel(renderer);
  scene.add(codePanel.group);

  scene.add(createSnow());

  let ice = null;

  // ---------- 后期：泛光 ----------
  const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(
    new THREE.Vector2(1, 1), CONFIG.bloom.strength, CONFIG.bloom.radius, CONFIG.bloom.threshold
  );
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // ---------- 布局：按屏幕比例摆放镜头、树、代码墙、木屋 ----------
  const isCoarse = matchMedia('(pointer: coarse)').matches;
  let pixelRatio = Math.min(
    window.devicePixelRatio || 1,
    isCoarse ? CONFIG.quality.mobileMaxPixelRatio : CONFIG.quality.maxPixelRatio
  );
  const camBase = new THREE.Vector3();
  const camTarget = new THREE.Vector3();

  function layout() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const aspect = w / h;

    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(pixelRatio);
    composer.setSize(w, h);
    shared.uScale.value = (h * pixelRatio) / (2 * tanHalf);

    // 竖屏/方屏时把镜头拉远，保证整棵树（含光带）都在画面里
    let z = 15;
    if (aspect < 1.05) z = Math.max(15, 9.8 / aspect / (2 * tanHalf));
    z = Math.min(z, 36);
    const camY = -2.8;
    const pitch = Math.atan(0.58 * tanHalf); // 让地平线落在画面约 79% 的高度
    camBase.set(0, camY, z);
    camTarget.set(0, camY + Math.tan(pitch) * z, 0);

    camera.aspect = aspect;
    camera.position.copy(camBase);
    camera.lookAt(camTarget);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);

    // 树：横屏放右侧，竖屏居中（平板方屏介于两者之间）
    const treeNdc = lerp(0, 0.46, smoothstep(0.8, 1.5, aspect));
    const treeX = worldAtDepth(camera, treeNdc, 0, 0).x;
    landscape.group.position.set(treeX, CONFIG.floorY, 0);
    tree.root.position.set(treeX, CONFIG.floorY + landscape.heightAt(0, 0), 0);
    aura.position.x = treeX;

    // 木屋：靠近屏幕右缘，部分藏在树后面
    const cabinX = worldAtDepth(camera, 0.8, 0, -4.5).x - treeX;
    landscape.placeCabin(clamp(cabinX, 5.4, 9.5));

    codePanel.layout(camera, aspect);

    const rw = Math.max(256, Math.round(w * pixelRatio * CONFIG.quality.reflection));
    const rh = Math.max(256, Math.round(h * pixelRatio * CONFIG.quality.reflection));
    if (!ice) {
      ice = createIce(rw, rh);
      scene.add(ice);
    } else {
      ice.getRenderTarget().setSize(rw, rh);
    }
  }
  layout();

  // 窗口尺寸变化（旋转手机、拖动窗口）：稍作合并，避免频繁重建
  let resizeRaf = 0;
  window.addEventListener('resize', () => {
    cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(layout);
  });

  // 鼠标 / 触摸视差（很轻微）
  const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
  window.addEventListener('pointermove', (e) => {
    pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
  });

  // ---------- 动画循环 ----------
  let elapsed = 0;
  let slowAcc = 0;
  let last = performance.now();

  function update(dt) {
    elapsed += dt;
    shared.uTime.value = elapsed;

    pointer.sx += (pointer.x - pointer.sx) * 0.04;
    pointer.sy += (pointer.y - pointer.sy) * 0.04;
    const k = CONFIG.camera.parallax;
    camera.position.set(camBase.x + pointer.sx * k, camBase.y - pointer.sy * k * 0.5, camBase.z);
    camera.lookAt(camTarget);

    sky.position.copy(camera.position);
    tree.update(dt, elapsed);
    landscape.update(dt, elapsed);
    codePanel.update(dt, elapsed);
  }

  const render = () => composer.render();

  function tick(now) {
    const t = now === undefined ? performance.now() : now;
    const dt = Math.min((t - last) / 1000, 0.05);
    last = t;
    update(dt);
    render();

    // 帧率过低时自动降低渲染分辨率
    if (CONFIG.quality.adaptive && elapsed > 2) {
      slowAcc = dt > 0.028 ? slowAcc + 1 : Math.max(0, slowAcc - 2);
      if (slowAcc > 45 && pixelRatio > 0.8) {
        pixelRatio = Math.max(0.75, pixelRatio - 0.25);
        slowAcc = 0;
        layout();
      }
    }
  }

  // ---------- 预热：编译着色器、画一帧，藏在开场页后面 ----------
  try { await renderer.compileAsync(scene, camera); } catch (_) { /* 老浏览器忽略 */ }
  update(0);
  render();

  let started = false;
  const api = {
    start() {
      if (started) return;
      started = true;
      last = performance.now();
      renderer.setAnimationLoop(tick);
    },
  };

  // ?manual 仅用于开发调试：由外部手动推进时间、单帧渲染
  if (new URLSearchParams(location.search).has('manual')) {
    window.__xmas = {
      canvas, renderer, scene, camera, bloom, tree, landscape, codePanel,
      get ice() { return ice; },
      advance(seconds, step = 1 / 30) { for (let t = 0; t < seconds; t += step) update(step); },
      render() { render(); return canvas.toDataURL('image/png'); },
    };
  }
  return api;
}
