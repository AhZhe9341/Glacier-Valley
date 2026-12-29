# Glacier Valley · 冰川山谷 3D 写实风景模拟器

一个采用 **「增量切片工程化 + 100% 纯代码程序化生成 + 核显红线自适应」** 开发的 Three.js + WebGL 2 写实高山冰川湖谷模拟器。零外部模型、零外部贴图、零外部音频、零 `localStorage`，推送 `main` 后经静态质检与 Vite 打包自动部署到 GitHub Pages。

## 工程架构与门禁（对齐《海上列车》制作模式）

- **增量切片推进（Slice-by-Slice）**：见 [`SLICES.md`](./SLICES.md)，每轮只精准迭代独立模块。
- **零依赖静态质检门禁（`scripts/check.mjs`）**：自动校验 V8 语法、ESM 导入导出、Worker 路径、GLSL `pow()` NaN 安全、Shader Uniform 对齐、DOM ID 完整性、无障碍视口、禁用 `localStorage` 与热路径分配。
- **核显红线与三档画质自适应**：见 [`CONSTRAINTS.md`](./CONSTRAINTS.md)，内置「自动 / 低 / 中 / 高」三档画质预设 + 30 帧滑动窗口动态缩放，所有地标静物均通过 `mergeBatch` 合批（5 Draw Calls）。

## 快速开始

```bash
npm install
npm run dev       # 本地 Vite 开发预览
npm run verify    # 运行静态质检 scripts/check.mjs + vite build 生产打包
npm run preview   # 预览 dist/ 生产产物
```

## 一键发布到 GitHub Pages

1. 推送本目录至 GitHub 仓库 `main` 分支：
   ```bash
   git init
   git add .
   git commit -m "feat(slice-1): Glacier Valley photorealistic baseline + CI quality gate"
   git branch -M main
   git remote add origin https://github.com/<你的用户名>/<仓库名>.git
   git push -u origin main
   ```
2. 在 GitHub 仓库 **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**。每次推送 `main` 会自动执行 `npm run check` → `npm run build` → 部署 `dist/`。

## 快捷键说明

| 按键 | 功能 |
| :--- | :--- |
| `W A S D` / 方向键 | 第一人称步行 / 航拍移动（自动巡游时按下立即交还控制） |
| `Shift` | 疾走 / 加速飞行 |
| `Space` / `Q` `E` | 跳跃 / 航拍模式垂直升降（支持潜入湖底体验水下滤镜与闷音） |
| 鼠标拖拽 / 点击湖面 | 环顾视角 / 激起湖面 20 槽位扩散涟漪 |
| `F` | 靠近木舟登船泛湖 / 靠岸离船（划行支持 `WASD` + `Shift`） |
| `V` | 切换第一人称步行 / 自由航拍视角 |
| `P` | 摄影取景模式（焦距 FOV、曝光 EV、单通道景深 DoF、2.39:1 宽银幕、明信片链接与无 UI PNG 导出） |
| `M` | 静音 / 开启环境音 |
| `H` | 隐藏 / 显示全部 UI 界面 |

## License

MIT
