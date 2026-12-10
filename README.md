# 3D 圣诞树网页

打开先是一个黑色的**彗星开场页**（彩色彗星从右上缓缓划向左下，中间是大按钮 `Christmas`）。
点击按钮后，一颗特别的大彗星沿对角线快速划过，画面沿彗星轨迹被"撕开"，露出主界面并开始播放音乐：
左侧是不断滚动的源代码（右端带透视倾斜、从左到右渐隐），右侧是缓缓自转的 3D 圣诞树，
天空飘雪，背景是雾中的松林、远岸山脊和亮着灯的原木小屋，脚下是带倒影的冰面。

纯前端、无需构建，部署到 GitHub Pages 即可访问；手机 / 平板 / 电脑会按屏幕比例自动布局。

## 本地预览

ES 模块不能直接双击 `index.html` 打开，需要起一个本地静态服务器，任选其一：

```bash
# 方式一：Python
python -m http.server 8000      # 然后访问 http://localhost:8000

# 方式二：Node
npx serve .

# 方式三：VS Code 安装 Live Server 插件，右键 index.html -> Open with Live Server
```

## 部署到 GitHub Pages

1. 在 GitHub 新建一个仓库（例如 `xmas-tree`），把本文件夹**里面的全部内容**上传到仓库根目录
   （`index.html` 必须在根目录；`.nojekyll`、`audio/`、`vendor/` 也要一起传）。
2. 仓库 `Settings` → `Pages` → `Build and deployment` → Source 选 **Deploy from a branch**，
   Branch 选 `main`，目录选 `/ (root)`，保存。
3. 等 1～2 分钟，访问 `https://<你的用户名>.github.io/<仓库名>/` 即可。

> three.js 已放在 `vendor/` 里，页面不依赖任何外部 CDN，国内访问也稳定。

## 目录结构

```
index.html              页面入口（含 import map、开场页、音乐开关）
audio/christmas.mp3     背景音乐（播放完自动循环；想换歌，直接替换这个文件，保持文件名不变）
css/style.css           样式：开场按钮、音乐开关、响应式
js/main.js              入口：先显示开场页，后台加载 3D 场景；管理音乐
js/intro.js             ★ 开场页：彗星背景、按钮、彗星撕裂转场
js/world.js             3D 世界：渲染器、泛光、按屏幕比例布局、动画循环
js/config.js            ★ 所有可调参数都在这里
js/code-text.js         ★ 左侧显示的代码文字（可换成你自己的）
js/code-panel.js        代码墙：语法高亮、滚动、透视倾斜、渐隐
js/tree.js              圣诞树：枝叶、积雪、彩灯、玻璃球、金色光带、星星、礼物
js/forest.js            松林、远岸林线、山脊、远岸土地
js/cabin.js             原木小屋：原木墙、积雪屋顶、发光窗户、炊烟
js/foliage.js           树与松林共用的枝叶/积雪材质
js/snow.js              飘雪（小雪点 + 大雪花，全部在 GPU 里计算）
js/scenery.js           天空、星空、冰面倒影、近处雪地、灯光
js/sparkle-material.js  闪烁光点材质（彩灯/星空/雪地闪光共用）
js/textures.js          Canvas 程序化贴图（光晕、星芒、雪花、包装纸）
vendor/three/           three.js 本体与用到的 addons（MIT 许可）
```

## 常用调整

| 想要的效果 | 改这里 |
| --- | --- |
| 画面整体更亮 / 更暗 | `js/config.js` → `exposure`（现在 0.82） |
| 光晕更强 / 更弱 | `bloom.strength`、`bloom.threshold` |
| 代码向上流动（像终端） | `code.direction = -1` |
| 代码滚得更快 / 更慢 | `code.scrollSpeed` |
| 树转得更快 / 更慢 | `tree.rotateSpeed` |
| 雪更大 / 更密 | `snow.dots` / `snow.flakes` |
| 低配机器更流畅 | `quality.maxPixelRatio = 1`、`quality.reflection = 0.35` |
| 转场时长 | `js/intro.js` 里 `setupTear()` 的 `Tc`（彗星横穿屏幕的秒数） |
| 按钮颜色 | `css/style.css` 里 `.start-btn` 的 `background` |

页面带有帧率自适应：帧率长期偏低时会自动降低渲染分辨率。

## 关于「华文行楷」字体

按钮文字使用系统自带的华文行楷：Windows（装有 Office）为 `STXingkai`，macOS / iOS 为 `Xingkai SC`。
Android 等没有该字体的设备会自动回退到楷体或系统手写体。
想让所有设备都显示行楷，把你有授权的字体文件放到 `fonts/xingkai.ttf`，再按 `css/style.css` 顶部注释里的说明启用即可。

## 说明

- 音乐由浏览器的自动播放策略决定：必须由用户点击才能出声，所以放在"点击按钮"那一刻开始播放。
  进入主界面后右上角有一个小喇叭按钮，可随时暂停 / 继续。
- 页面上不显示任何人名或时间；左侧代码文本里也刻意避开了这类内容。
- 需要支持 import map 的浏览器：Chrome / Edge 89+、Firefox 108+、Safari 16.4+，并开启 WebGL2。
- 鼠标移动时主界面有轻微视差。
GitHub Pages deployment trigger
