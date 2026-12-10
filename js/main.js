import { initIntro } from './intro.js';

// ------------------------------------------------------------
//  入口：先立刻显示开场页；three.js 与 3D 场景在后台加载、预热
// ------------------------------------------------------------
const params = new URLSearchParams(location.search);
const notice = document.getElementById('notice');
const canvas = document.getElementById('scene');
const audio = document.getElementById('bgm');
const soundBtn = document.getElementById('sound-btn');

function fail(msg) {
  notice.textContent = msg;
  notice.hidden = false;
}

// ---------- 背景音乐 ----------
audio.loop = true;          // 播放完自动循环
audio.volume = 0.85;

function playMusic() {
  const p = audio.play();
  if (p && p.catch) p.catch(() => { /* 被浏览器拦截时，点右上角的音乐按钮即可播放 */ });
}

function syncSoundBtn() {
  soundBtn.classList.toggle('off', audio.paused);
  soundBtn.setAttribute('aria-pressed', String(!audio.paused));
}
audio.addEventListener('play', syncSoundBtn);
audio.addEventListener('pause', syncSoundBtn);
soundBtn.addEventListener('click', () => {
  if (audio.paused) playMusic(); else audio.pause();
});

// ---------- 3D 世界（动态加载，不挡住开场页）----------
let world = null;
const worldReady = import('./world.js')
  .then((m) => m.createWorld(canvas))
  .then((w) => { world = w; })
  .catch((err) => {
    console.error(err);
    fail('当前浏览器无法启用 WebGL，请换用最新版 Chrome / Edge / Safari。');
    throw err;
  });
worldReady.catch(() => {});

// ---------- 开场页 ----------
const manual = params.has('manual');
if (manual && !params.has('intro')) {
  // 开发调试：跳过开场页
  document.getElementById('intro').remove();
} else {
  initIntro({
    worldReady,
    manual,
    onClick: playMusic,
    onTear: () => world && world.start(),
    onDone: () => {
      soundBtn.hidden = false;
      requestAnimationFrame(() => soundBtn.classList.add('show'));
      syncSoundBtn();
    },
  });
}
