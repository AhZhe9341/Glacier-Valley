# Glacier Valley · 增量切片台账（Slice-by-Slice）

采用《海上列车》同款精准小切片推进模式：每个 Slice 只触碰 1～3 个核心模块，独立通过 `npm run verify` 后合入 `main` 自动部署，彻底避免长上下文失控。

## 已完成切片

### Slice 1：写实冰川山谷核心场景 + 工程化质检门禁
- **工程基建**：接入 `Vite 5` + 零依赖质检脚本 `scripts/check.mjs` + GitHub Actions 自动校验并部署 `dist/` 至 GitHub Pages。
- **渲染升级**：14 步远山高度图自阴影、三平面花岗岩地形、共享移动云影、半分辨率斜截裁剪湖面倒影、山涧溪流与贴水晨雾。
- **尺度与扎根**：合批渲染的南岸可行走风化木栈道、徒步堆石路标、苔藓枯木，全场景烘焙地面 Contact AO + 顶点接触暗部。
- **核显适配与 Bug 修复**：接入三档画质自适应（自动/低/中/高）、全量 GLSL `pow()` NaN 加固、修复 `weather.js` 变量自引用错误，合并 `landmarks.js` 至 5 Draw Calls。

### Slice 2（当前版本）：Web Audio 升级 HRTF 3D 空间化声场
- **触碰文件**：`src/env/audio.js`、`src/main.js`、`src/world/stream.js`、`src/env/weather.js`、`src/world/foliage.js`、`src/ui/controls.js`、`index.html`
- **已完成目标**：
  - 实时同步 `AudioListener` 位置与朝向（支持现代 AudioParam 与旧版 WebKit 回退），零热路径对象分配。
  - 山涧溪流（沿样条动态追踪最近水段）与湖岸拍浪升级为 `PannerNode (HRTF)` 3D 空间声源。
  - 雷雨天闪电记录精确三维方位角，声速延迟到达的雷声通过临时 HRTF `PannerNode` 从对应方向轰鸣并自动释放节点。
  - 新增纯 Web Audio 合成的盘旋山鹰鸣叫（带喉部颤音与山谷回声），晴朗白天按真实高空鹰坐标播放。

---

## 待规划后续切片（按需逐轮推进）

### Slice 3：木栈道微叙事与程序化精雕道具
- **触碰文件**：`src/world/landmarks.js`、`src/core/textures.js`
- **目标**：使用 `ExtrudeGeometry` 与 `LatheGeometry` 在栈道旁新增随湖浪轻晃的系泊小木舟、黄铜防风煤油灯（夜间自动点亮并在湖面形成暖色倒影光柱）与木质海拔里程牌。

### Slice 4：极光夜空与季节氛围开关（可选）
- **触碰文件**：`src/env/skyAndLight.js`、`src/config.js`、`src/ui/controls.js`
- **目标**：高纬度晴朗深夜在北峰上空缓慢浮现低饱和真实北欧极光帘幕，并与湖面实时倒影联动。
