<div align="center">

<!-- 建议截图：1920x1080，在控制面板点击「极光午夜」（23:12 晴朗冬夜）于南岸木栈道取景，同框呈现系泊木舟、点亮的黄铜防风煤油灯、北峰极光帘幕与对岸木屋暖窗倒影。 -->
<img src="docs/screenshots/hero.png" alt="从南岸风化木栈道望向冰川湖、北岸原木避难所与雪峰的实时渲染画面" width="100%" />

# Glacier Valley · 冰川山谷

运行于浏览器 Three.js 与 WebGL 2 之上的全程序化高山冰川湖谷模拟器，零外部模型、贴图与音频资源。

[在线体验](https://ahzhe9341.github.io/Glacier-Valley/) · [技术实现](#内部实现) · [English](./README.md)

<p>
  <img src="https://img.shields.io/badge/Three.js-0.168-1f2937?style=flat-square" alt="Three.js 0.168" />
  <img src="https://img.shields.io/badge/WebGL-2.0-1f2937?style=flat-square" alt="WebGL 2.0" />
  <img src="https://img.shields.io/badge/Vite-5.4-1f2937?style=flat-square" alt="Vite 5.4" />
  <img src="https://img.shields.io/badge/License-MIT-1f2937?style=flat-square" alt="MIT License" />
</p>

</div>

---

清晨 07:24，你站在伸入冰川湖的南岸旧木栈道上。贴水薄雾正沿着湖面缓缓漂移，远山山脊的投影压过花岗岩坡面，西北角的融雪山涧从碎石沟壑跌入湖湾。走到栈道尽头跨进系泊木舟，解缆划向湖心，对岸林缘的北欧原木避难所正升起细长炊烟。将时辰拨至晴朗冬夜，五层电离层极光在云隙后方展开，与防风煤油灯、北岸窗光一起倒映在带薄冰霜缘的湖面上。

整套场景约 7,450 行原生 ES2022 JavaScript（18 个模块）、517 行 CSS 与 158 行 HTML，运行时仅依赖 `three`。所有几何体、12 张离屏 Canvas PBR 贴图、自定义着色器与空间化环境音均在客户端实时生成，不引入外部素材，也不读写 `localStorage`。

## 场景与体验

<table>
  <tr>
    <td width="50%">
      <!-- 建议截图：晨光下的南岸木栈道，近景包含木质海拔里程牌、黄铜煤油灯与系泊木舟。 -->
      <img src="docs/screenshots/pier-rowboat.png" alt="南岸风化木栈道、木质海拔里程牌、黄铜防风灯与系泊木舟" width="100%" />
      <p><strong>木栈道与登舟泛湖。</strong>沿合批渲染的旧木栈道行至湖边，按 <code>F</code> 登舟外展双桨，伴随桨尖扩散涟漪与划水声驶入湖心。</p>
    </td>
    <td width="50%">
      <!-- 建议截图：黄昏时分的北岸原木避难所，六格暖窗点亮、石烟囱飘出白烟并映在湖面。 -->
      <img src="docs/screenshots/nordic-cabin.png" alt="北岸北欧原木避难所的夜间暖窗、石烟囱炊烟与湖面倒影" width="100%" />
      <p><strong>北岸原木避难所。</strong>湖对岸坐落着深埋石基与原木榫角的徒步小屋，屋顶随降雪和冬季积白，靠近可听到空间化的柴火壁炉噼啪声。</p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <!-- 建议截图：晴朗隆冬午夜，北岭上空浮现翠绿至淡紫的极光帘幕，湖面带月光银路与岸边薄冰。 -->
      <img src="docs/screenshots/aurora-winter.png" alt="冬季晴朗夜空的北欧极光帘幕与湖岸薄冰霜缘" width="100%" />
      <p><strong>极光夜空与三季流转。</strong>在初夏草甸、深秋落叶松与隆冬薄冰之间平滑插值，或一键切至极光午夜，观察被云层遮挡的真实极光倒影。</p>
    </td>
    <td width="50%">
      <!-- 建议截图：P 键摄影取景模式，开启 2.39:1 电影黑边与浅景深，前景煤油灯清晰、远山虚化。 -->
      <img src="docs/screenshots/photo-mode.png" alt="摄影取景模式下的单通道景深效果与 2.39:1 宽银幕构图" width="100%" />
      <p><strong>摄影取景与明信片链接。</strong>按 <code>P</code> 定格时间，调节焦距、曝光、景深与 2.39:1 宽银幕遮幅，导出无 UI PNG 或复制当前视角的无状态分享链接。</p>
    </td>
  </tr>
</table>

## 内部实现

**后台异步生成与接触环境光遮蔽。**Web Worker 在后台计算 440 × 440 米地形高度场（256 × 256 网格）、西北冰川溪谷，以及 920 棵近景冷杉、1,900 棵远景交叉卡松树、540 块巨石、6,400 簇高山草与 16 根倒伏枯木。同时烘焙一张 512 × 512 `RGBA16F` 共享数据纹理，四个通道依次存储海拔高度、溪流湿润度、地物地面 Contact AO 与地形坡度。

**地形三平面花岗岩与远山自阴影。**陡峭岩壁采用三平面采样避免贴图拉伸，并在 2048 × 2048 近距 PCF 阴影贴图之外，于片元着色器中沿太阳方向步进采样高度图（按画质档位 6 / 10 / 14 步）形成大尺度山脊阴影。叠加与天空同步移动的 FBM 云影，以及隆冬晴天视角相关的雪地微晶闪烁。

**半分辨率平面倒影与多源涟漪。**湖水通过斜截近平面裁剪渲染半分辨率镜像倒影，避免水底地形穿帮。片元内融合 Beer-Lambert 深度吸收、浅水焦散、月光银路与冬季岸边薄冰霜缘，并用 20 槽位环形缓冲统一驱动点击、涉水、划桨、船尾尾波、雨滴、溪口注水与 4 只游弋水鸟激起的扩散涟漪。

**天穹极光与纯 GPU 季节插值。**单一球形天穹完成瑞利/米氏散射、星空银河、FBM 体积感云层以及 5 层电离层极光帘幕（557.7 nm 氧绿至 630 nm 淡紫光谱），极光位于云层之后以形成真实暗剪影。初夏、深秋、隆冬三季切换完全由 GPU Uniform 在约 2 秒内平滑过渡，零网格重建。

**纯 Web Audio 的 HRTF 3D 声场。**无外部音频文件，全部由白/粉红噪声缓冲与振荡器实时合成。听者每帧同步相机位置与朝向，通过 `PannerNode (HRTF)` 定位最近溪流样条点、湖岸与船舷拍水、按冷空气声速（338 m/s）延迟到达的定向雷声、白天高空盘旋山鹰鸣叫及北岸木屋壁炉声；潜入湖底时主滤波器平滑收至 360 Hz。

**单通道 HDR 后期与核显自适应调节。**场景渲染至线性 `HalfFloat` 缓冲后，在一个全屏后期 Pass 内依次完成摄影模式深度景深、阈值 1.08 的 9 采样克制泛光、深度遮挡丁达尔光、水下折射与焦散、ACES Filmic 色调映射、暗角、胶片颗粒及 2.39:1 宽银幕黑边。30 帧滑动窗口调节器自动缩放像素比并在低/中/高三档间切换（低档启用倒影隔帧渲染），配合 `visibilitychange` 重置与上下文丢失恢复保持稳定帧率。

## 操作方式

| 操作 | 功能 |
| :--- | :--- |
| `W A S D` / 方向键 | 第一人称步行、木舟划行转向或自由航拍移动 |
| `Shift` | 疾走、加速划桨或航拍提速 |
| `Space` / `Q` `E` | 步行跳跃，或航拍模式升降（支持潜入湖底） |
| 鼠标拖拽 / 点击湖面 | 环顾视角 / 在湖面点击位置激起扩散涟漪 |
| `F` | 靠近木舟登船泛湖，或靠岸系泊离船 |
| `V` | 切换第一人称步行与自由航拍视角 |
| `P` / `Esc` | 进出摄影取景模式（焦距、曝光、景深、对焦、2.39:1、PNG 导出） |
| `M` | 静音或开启程序化环境音 |
| `H` | 隐藏或显示全部 HUD 界面 |
| 触屏设备（`<= 820 px` 或粗指针） | 自动折叠控制面板；左下角虚拟摇杆步行/划船，右侧划屏环顾 |

## 本地运行

需要 Node.js 18 及以上版本。

```bash
npm install
npm run dev       # 启动本地 Vite 开发预览
npm run verify    # 运行零依赖静态质检（scripts/check.mjs）与生产打包
npm run preview   # 本地预览 dist/ 生产产物
```

`scripts/check.mjs` 在每次打包前自动校验 V8 ESM 语法、相对导入与 Worker 路径、GLSL `pow()` 非负底数安全、Shader Uniform 对齐、`index.html` DOM ID 完整性、无障碍视口规范、零 `localStorage` 与热路径零分配。推送至 `main` 分支后由 GitHub Actions 自动质检并部署 `dist/` 至 GitHub Pages。

### 明信片分享 URL 参数

点击面板或摄影栏中的**复制明信片分享链接**，会将当前视角与环境参数写入 URL 查询串，打开链接即可直达同款画面。

| 参数 | 含义 | 示例 |
| :--- | :--- | :--- |
| `x`, `y`, `z` | 相机世界坐标（单位：米） | `x=14.00&y=2.65&z=46.50` |
| `yaw`, `pitch` | 相机偏航角与俯仰角（弧度） | `yaw=0.120&pitch=-0.040` |
| `m` | 相机模式（`walk`、`fly`、`boat`） | `m=boat` |
| `t` | 时辰光照（`0`–`24` 小时） | `t=23.20` |
| `w` | 天气预设（`clear`、`mist`、`rain`、`storm`、`snow`） | `w=clear` |
| `s` | 季节预设（`summer`、`autumn`、`winter`） | `s=winter` |
| `au` | 设为 `0` 关闭极光夜空 | `au=0` |
| `fov`, `ev` | 视场角（`22`–`85` 度）与曝光补偿（`-1.5`–`1.5` EV） | `fov=38&ev=0.3` |
| `dof`, `fd`, `lb` | 景深强度（`0`–`1`）、对焦距离（米）、`1` 开启 2.39:1 黑边 | `dof=0.45&fd=18&lb=1` |

## 性能与体积

`npm run build`（Vite 5.4.21）实测生产产物体积：

| 产物文件 | 压缩前 | Gzip |
| :--- | ---: | ---: |
| `dist/index.html` | 6.34 kB | 2.17 kB |
| `dist/assets/index-*.css` | 8.07 kB | 2.40 kB |
| `dist/assets/terrainWorker-*.js` | 6.87 kB | — |
| `dist/assets/index-*.js` | 161.13 kB | 54.26 kB |
| `dist/assets/three-*.js` | 519.37 kB | 132.67 kB |

不同硬件环境下的实机帧率与帧时间：

| 硬件与分辨率 | 画质档位 | 平均帧率 | p95 帧时间 | 说明 |
| :--- | :--- | :--- | :--- | :--- |
| `[TODO: 补充核显实测数据，如 Intel Iris Xe 1080p]` | 低 / 自动 | `[TODO]` | `[TODO]` | 倒影隔帧渲染、6 步高度图自阴影 |
| `[TODO: 补充独显或 Apple Silicon 实测数据]` | 高 | `[TODO]` | `[TODO]` | 0.45x 平面倒影、14 步自阴影、18 步丁达尔光 |

## 目录结构

```text
.
├── index.html                  # 主画布、控制面板、摄影取景栏与移动端触控层
├── vite.config.js              # 相对路径配置、ES Worker 构建与 Three.js 独立分包
├── scripts/
│   └── check.mjs               # 零依赖静态质检门禁（语法、GLSL pow、Uniform、DOM）
├── src/
│   ├── config.js               # 地形尺度、栈道/木屋坐标、天气/季节/画质预设
│   ├── main.js                 # 启动装配、URL 参数还原、主渲染循环与上下文恢复
│   ├── core/
│   │   ├── governor.js         # 30 帧滑动窗口帧率调节器与画质档位自动升降
│   │   ├── postProcess.js      # 单通道 HDR 景深、泛光、丁达尔光、水下滤镜与 ACES
│   │   └── textures.js         # 12 张离屏 Canvas PBR 贴图（针叶、木板、原木、路牌）
│   ├── env/
│   │   ├── audio.js            # 纯 Web Audio HRTF 3D 空间声场与程序化音效合成
│   │   ├── skyAndLight.js      # 瑞利/米氏天穹、星空、FBM 云层、5 层极光与主光阴影
│   │   └── weather.js          # GPU 雨雪粒子、远山闪电与声速延迟雷声队列
│   ├── world/
│   │   ├── terrainMath.js      # 噪声地貌、冰川湖盆、溪谷雕刻与地面 Contact AO 烘焙
│   │   ├── terrainWorker.js    # Web Worker 异步封装与 TypedArray 零拷贝回传
│   │   ├── terrain.js          # 三平面花岗岩、高度图自阴影、雪地微晶闪烁与巨石
│   │   ├── water.js            # 半分辨率平面倒影、20 槽涟漪、月光银路与冬季冰缘
│   │   ├── stream.js           # 下行山涧溪流网格与最近声源点查询
│   │   ├── foliage.js          # 远近两级冷杉林、草甸、盘旋山鹰、水鸟与夏夜萤火虫
│   │   ├── landmarks.js        # 合批木栈道、动态双桨木舟、煤油灯、里程牌与北岸木屋
│   │   ├── mist.js             # 贴湖面漂移的柱状广告牌晨雾
│   │   └── tour.js             # 第一人称步行、划船、自由航拍、自动巡游与虚拟摇杆
│   └── ui/
│       ├── controls.js         # 面板交互、快捷键、摄影参数、触控摇杆与分享提示
│       └── styles.css          # 半透明 HUD 样式、三分线网格与移动端响应式布局
├── CONSTRAINTS.md              # 核显预算、合批红线、GLSL 安全与零存储工程规范
└── SLICES.md                   # 增量切片迭代台账（Slice 1 至 Slice 6）
```

## 延伸文档与协议

| 文档 | 主题 |
| :--- | :--- |
| [`CONSTRAINTS.md`](./CONSTRAINTS.md) | 核显性能红线、Draw Call 合批规则、GLSL 安全与零存储约束 |
| [`SLICES.md`](./SLICES.md) | Slice 1 至 Slice 6 逐切片功能范围与文件改动记录 |

基于 [Three.js](https://threejs.org/)（MIT）与 [Vite](https://vitejs.dev/)（MIT）构建，运行于浏览器原生 WebGL 2 与 Web Audio API。不包含任何第三方 3D 模型、图片贴图或录音素材。

本项目遵循 [MIT License](./package.json) 开源。
