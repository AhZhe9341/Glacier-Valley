# Glacier Valley · 工程硬约束规范（CONSTRAINTS）

本项目遵循「增量切片工程化 + 100% 纯代码程序化生成 + 核显红线驱动」原则，所有 Slice 合并前必须满足以下不可妥协的红线：

## 1. 性能与核显红线（Intel Iris Xe 等集成显卡基准）
- **三档画质自适应**：内置 `低 / 中 / 高` 三档画质预设 + 自动帧时间调节器（`src/core/governor.js`），动态控制像素比上限、阴影贴图分辨率（`1024`/`2048`）、平面倒影缩放与隔帧刷新、高度图自阴影步数、丁达尔光步数及低档泛光开关。
- **严控 Draw Call**：静物地标（木栈道、桩基、堆石、枯木）必须通过 `mergeBatch` 合批，植被与巨石必须使用 `InstancedMesh` 实例化渲染。
- **合并后期 Pass**：线性 HDR 渲染后统一在单个全屏 `PostProcessPass` 中完成丁达尔光、克制泛光、水下折射滤镜、ACES Filmic 色调映射与胶片颗粒。
- **热路径零对象分配**：`update()` / `animate()` / `renderReflection()` 内禁止高频 `new THREE.*`、`.clone()` 或 `[]` 数组分配（由 `scripts/check.mjs` 自动拦截）。

## 2. 100% Code-First 纯代码程序化
- 零外部 `.glb`/`.gltf` 模型、零外部图片贴图、零外部 `.mp3`/`.wav` 音频文件。
- 所有 PBR 纹理通过离屏 2D Canvas 实时绘制，音频通过原生 Web Audio 节点实时合成。

## 3. 安全、无障碍与零存储
- **无 `localStorage` / `sessionStorage`**：页面零持久化存储依赖，打开即干净状态。
- **无障碍视口**：严禁在 `<meta name="viewport">` 中设置 `user-scalable=no` 或 `maximum-scale=1`。
- **GLSL `pow()` NaN 安全**：所有着色器内 `pow(base, exp)` 的底数必须显式非负（`max(0.0, ...)` / `clamp(...)` / `abs(...)`），避免在 Intel/Metal GPU 上产生黑色 NaN 像素。

## 4. 自动化门禁
每次提交前必须执行：
```bash
npm run verify   # 等价于 npm run check && npm run build
```
