# Glacier Valley · 增量切片台账（Slice-by-Slice）

采用《海上列车》同款精准小切片推进模式：每个 Slice 只触碰 1～3 个核心模块，独立通过 `npm run verify` 后合入 `main` 自动部署，彻底避免长上下文失控。

## 已完成切片

### Slice 1：写实冰川山谷核心场景 + 工程化质检门禁
- **工程基建**：接入 `Vite 5` + 零依赖质检脚本 `scripts/check.mjs` + GitHub Actions 自动校验并部署 `dist/` 至 GitHub Pages。
- **渲染升级**：14 步远山高度图自阴影、三平面花岗岩地形、共享移动云影、半分辨率斜截裁剪湖面倒影、山涧溪流与贴水晨雾。
- **尺度与扎根**：合批渲染的南岸可行走风化木栈道、徒步堆石路标、苔藓枯木，全场景烘焙地面 Contact AO + 顶点接触暗部。
- **核显适配与 Bug 修复**：接入三档画质自适应（自动/低/中/高）、全量 GLSL `pow()` NaN 加固、修复 `weather.js` 变量自引用错误，合并 `landmarks.js` 至 5 Draw Calls。

### Slice 2：Web Audio 升级 HRTF 3D 空间化声场
- **触碰文件**：`src/env/audio.js`、`src/main.js`、`src/world/stream.js`、`src/env/weather.js`、`src/world/foliage.js`、`src/ui/controls.js`、`index.html`
- **已完成目标**：
  - 实时同步 `AudioListener` 位置与朝向（支持现代 AudioParam 与旧版 WebKit 回退），零热路径对象分配。
  - 山涧溪流（沿样条动态追踪最近水段）与湖岸拍浪升级为 `PannerNode (HRTF)` 3D 空间声源。
  - 雷雨天闪电记录精确三维方位角，声速延迟到达的雷声通过临时 HRTF `PannerNode` 从对应方向轰鸣并自动释放节点。
  - 新增纯 Web Audio 合成的盘旋山鹰鸣叫（带喉部颤音与山谷回声），晴朗白天按真实高空鹰坐标播放。

### Slice 3：木栈道微叙事与程序化精雕道具
- **触碰文件**：`src/world/landmarks.js`、`src/core/textures.js`、`src/world/water.js`、`src/main.js`、`index.html`、`SLICES.md`
- **已完成目标**：
  - 使用 `ExtrudeGeometry` 构建合批系泊木舟（外扩船舷、船底板、三道坐板与船内木桨），通过麻绳系泊于栈道右侧并随风速与湖浪柔和起伏摇摆（仅 1 Draw Call）。
  - 使用 `LatheGeometry` 车削黄铜防风煤油灯（灯座油壶、防风罩、气道管、鼓形玻璃罩与烛焰），黄昏/夜间/暴雨阴暗时自动点亮并带微风摇曳火光，在湖面着色器中投出随波纹拉长的暖琥珀色倒影光柱。
  - 使用 `ExtrudeGeometry` 与 512×256 离屏 Canvas 雕刻木质海拔里程牌（带防雪坡顶、铁铆钉与方向指示，立柱与帽檐合批进现有桩基网格）。

### Slice 4：高纬度北欧极光夜空与三季氛围切换
- **触碰文件**：`src/config.js`、`src/env/skyAndLight.js`、`src/world/terrain.js`、`src/world/foliage.js`、`src/world/water.js`、`src/world/tour.js`、`src/main.js`、`src/ui/controls.js`、`src/ui/styles.css`、`index.html`、`SLICES.md`
- **已完成目标**：
  - 在天穹着色器内实现 5 层电离层投影的北欧极光帘幕（零额外 Draw Call、位于云层之后形成真实云影遮挡、采用 557.7nm 翠绿至 630nm 淡紫低饱和光谱），并随半分辨率平面倒影与湖面北岸微光实时联动。
  - 新增「初夏 / 深秋 / 隆冬」三季平滑过渡开关（纯 GPU Uniform 驱动，零网格重建）：深秋混交金色落叶松与赭红高山苔原；隆冬雪线压至湖岸、树冠厚覆白雪、冰蓝深水并联动脚步踩雪声。
  - 控制面板新增「极光夜空」开关与一键「✦ 极光午夜」直达按钮（瞬移南岸栈道、切晴朗冬夜 23:12，同框观赏北峰极光、湖面极光倒影与防风煤油灯柱）。

---

### Slice 5：登舟泛湖 — 第一人称木舟划行与动态木桨
- **触碰文件**：`src/world/landmarks.js`、`src/world/tour.js`、`src/env/audio.js`、`src/main.js`、`src/ui/controls.js`、`src/ui/styles.css`、`index.html`、`SLICES.md`
- **已完成目标**：
  - 盘活 Slice 3 的系泊木舟：将双桨分离为绕舷侧桨锁转动的关节木桨（无人时收纳于船舷内侧，登舟后自动外展并随划行/转向节奏入水划动），系泊麻绳离岸自动解缆。
  - 新增 `'boat'` 第一人称泛湖模式（靠近木舟按 `F` 或点击面板「登舟泛湖」一键登船）：`W/S` 惯性划行、`A/D` 差速转向、`Shift` 加速、鼠标拖拽 360° 环顾，并带船身水深与栈道防碰撞保护。
  - 划桨入水同步触发左右桨尖涟漪、船尾尾波涟漪以及纯 Web Audio 合成的划水声与桨锁木质轻响（`playOarStroke` / `playBoatCreak`）；靠近栈道或浅滩按 `F` 靠岸下船，湖心按 `F` 自动安全返航系泊。

### Slice 6：全方位打磨 + 移动端触控 + 北岸原木避难所 + 明信片分享 + 生态补全
- **触碰文件**：`vite.config.js`、`index.html`、`src/config.js`、`src/main.js`、`src/core/governor.js`、`src/core/textures.js`、`src/core/postProcess.js`、`src/world/terrainMath.js`、`src/world/terrain.js`、`src/world/water.js`、`src/world/landmarks.js`、`src/world/foliage.js`、`src/world/tour.js`、`src/env/audio.js`、`src/ui/controls.js`、`src/ui/styles.css`、`SLICES.md`、`README.md`
- **已完成目标**：
  - **5 处精细打磨**：修复湖心划船水声衰减（新增船速联动轻拍船壳水声）；水体新增晴夜月光银路高光，雪坡新增视角微晶闪烁（Snow Glint）；木桨外展改为帧率无关指数插值，低档画质启用平面倒影隔帧渲染省核显填充率；接入 `visibilitychange` 帧率窗口重置与 `webglcontextlost/restored` 优雅提示；`vite.config.js` 调整分包阈值消除 500kB 告警。
  - **6A 移动端触控适配**：触屏/窄屏自动折叠面板、左下角虚拟摇杆（同时兼容步行/航拍/划船）、右侧多指独立触控环顾与快捷登舟/跳跃钮。
  - **6B 北岸北欧原木避难所**：在北岸（`-9.5, -62.0`）合批建造带深埋石基、原木榫角、雪顶斜坡、夜间暖光六格窗、石烟囱与 GPU 漂移炊烟的徒步避难所，湖面投出远岸窗光倒影，靠近触发 HRTF 3D 柴火壁炉噼啪声。
  - **6C URL 明信片分享 + 摄影升级**：无 `localStorage` 一键生成包含机位/时辰/天气/季节/极光/焦距/曝光/景深的分享链接；`P` 键摄影模式新增单通道深度景深（DoF + 对焦距离）与 2.39:1 电影宽银幕黑边（支持直出 PNG）。
  - **6D 生态微生命与冬季冰缘**：湖面新增 4 只带柔和尾波涟漪游弋的潜鸟/水鸭、暖季晴夜岸边草甸漂浮 180 只暖黄萤火虫、隆冬浅水湖岸浮现半透明薄冰霜缘。


### Slice 7：渲染修复、核显减负、生态闭环与无障碍加固
- **触碰文件**：`.gitattributes`、`index.html`、`scripts/check.mjs`、`src/config.js`、`src/main.js`、`src/core/postProcess.js`、`src/env/skyAndLight.js`、`src/env/weather.js`、`src/env/audio.js`、`src/world/terrain.js`、`src/world/water.js`、`src/world/landmarks.js`、`src/world/mist.js`、`src/world/stream.js`、`src/world/foliage.js`、`src/world/tour.js`、`src/ui/controls.js`、`src/ui/styles.css`、`CONSTRAINTS.md`、`SLICES.md`、`README.md`、`README.zh-CN.md`
- **已完成目标**：
  - **渲染与热路径修复**：北岸木屋发光窗格接入距离雾衰减消除雾天穿帮；平面倒影剔除雨雪与烟囱炊烟粒子；消除 `water.renderReflection()` 每帧数组分配；地形着色器移除未使用的 `uLightningFlash` 并复用 `micro`/`snowMask`/`totalWet`，每像素减少 8 个倍频程 FBM 噪声与 1 次纹理采样；摄影景深改为实时同步相机 `near/far` Uniform。
  - **核显填充率与生态细节**：低档画质自动切换 `1024×1024` 阴影贴图并跳过 9 采样泛光；湖面网格精简 57% 顶点并在平静水面跳过 20 槽涟漪循环；晨雾接入高度图软边消隐消除切坡硬边；隆冬山涧减缓流速并凝结岸边冰霜；山鹰在黑夜与暴风雪中自动归巢；所有一次性 Web Audio 节点补齐 `onended` 主动断连。
  - **无障碍、跨浏览器与门禁升级**：控制面板标题改为语义化 `<button>` 并同步 `aria-expanded` 与全量切换钮 `aria-pressed`；补齐 `:focus-visible` 焦点环、`prefers-reduced-motion`、Firefox 滑块样式、`100dvh` 与 iOS `safe-area-inset`；新增内联 SVG 图标与 OpenGraph 元信息；`scripts/check.mjs` 新增死 Uniform 检测与 `renderReflection` 数组分配硬拦截，新增 `.gitattributes` 统一 LF 换行。


### Slice 8（当前版本）：电影片头式封面 — 不对称留白、实时呼吸运镜与无缝入戏
- **触碰文件**：`index.html`、`src/config.js`、`src/main.js`、`src/world/tour.js`、`src/ui/controls.js`、`src/ui/styles.css`、`SLICES.md`、`README.md`、`README.zh-CN.md`
- **已完成目标**：
  - **专属片头机位与首帧预热**：新增 `COVER_SHOT` 斜向构图（右侧 2/3 同框呈现风化木栈道、黄铜煤油灯、轻晃木舟、冰川湖晨雾与北岸原木木屋炊烟，左下 1/3 留出干净湖水负空间），在揭开加载幕前预渲染完整首帧与平面倒影，叠加极慢速呼吸感运镜（自动遵循 `prefers-reduced-motion`）。
  - **局部柔光暗角与三层极简排版**：摒弃全屏黑幕，仅在左下角文字区铺设局部椭圆柔化暗角，保留 3D 湖面与雪峰原色；只排布 `ALPINE VALLEY · 61°52′N`、衬线体主标题「冰川山谷」与细线入口按钮「踏入山谷 →」（支持点击及 `Enter`/`Space` 触发）。
  - **1.2 秒无缝入戏与进场提示自动淡出**：点击入口同步解锁 HRTF 3D 声场，锁定干扰输入并以双平滑 S 曲线在 1.2 秒内平稳推镜至南岸栈道第一人称站立视角；落地后浮现控制面板与底部快捷键提示条，并在 9 秒后（或开始移动 2.2 秒后）自动柔和淡出；携带明信片 URL 参数（或 `?cover=0`）访问时自动跳过封面直达目标机位。
