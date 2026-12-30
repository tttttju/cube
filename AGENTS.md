# PRISM CUBE（棱镜魔方）项目开发与提交要求

本文件定义了 **《棱镜魔方 · PRISM CUBE》** 项目的长期工程约定，所有协作者与 AI 助手在本仓库中操作时均须遵守。

## 1. Git 提交身份要求（强制）
- 本仓库所有提交的 **Author** 与 **Committer** 必须统一为：
  - `user.name`: `tttttju`
  - `user.email`: `tttttju@users.noreply.github.com`
- 仅在当前仓库配置本地身份（严禁修改系统全局 `~/.gitconfig`）：
  ```bash
  git config --local user.name "tttttju"
  git config --local user.email "tttttju@users.noreply.github.com"
  ```
- 每次执行 `git commit` 前，必须确认 `git config --local user.name` 为 `tttttju` 且 `git config --local user.email` 为 `tttttju@users.noreply.github.com`。

## 2. 提交信息与代码质量规范
- 提交信息遵循 Conventional Commits 风格（如 `feat:`、`fix:`、`chore:`、`docs:`、`test:`）。
- 涉及代码改动提交前，必须运行 `npm test && npm run build`，确保群论求解器测试、TypeScript 严格类型检查与 Vite 生产构建零错误。
- 不要将 `node_modules/`、`dist/` 或任何本地敏感配置提交到仓库。

## 3. 项目方向与工程架构边界
- 核心定位为 **3D 全息磁力魔方交互教学与律动闯关游戏**（Web3D：`Vite + TypeScript + Three.js + WebAudio + WebBluetooth`），兼顾“赛博磁吸机械炫酷质感”与“统一触发器层先法有效教学”。
- 严格遵循 `State !== Mesh`（群论状态机与 3D 网格解耦）及真实 WCA 标准魔方配色手性，所有视觉特效、音频合成、代码与教学文案均保持原创。
