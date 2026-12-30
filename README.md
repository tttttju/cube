# 💠 棱镜魔方 · PRISM CUBE

支持 **二阶（2×2×2）· 三阶（3×3×3）· 四阶（4×4×4）** 一键无缝切换的 3D 全息磁力魔方交互教学与律动闯关游戏。

- **设计文档**：[DESIGN.md](./DESIGN.md)
- **协作与提交规范**：[AGENTS.md](./AGENTS.md)
- **技术栈**：`Vite + TypeScript + Three.js + WebAudio + WebBluetooth`

## 快速启动

```bash
./start.sh
# 或手动运行：
npm install
npm run dev
```

## 自动化测试与构建校验

```bash
npm test        # 校验 WCA 群论手性、54格奇偶校验器与 150 组随机打乱人类教学求解器 100% 收敛
npm run build   # TypeScript 严格类型检查与生产构建
```

## Android Pad 离线 App（Capacitor + GitHub Actions 自动出包）

- 本仓库已内置 Capacitor Android 平板工程（`android/`）与云端自动化构建工作流（[.github/workflows/android-apk.yml](./.github/workflows/android-apk.yml)）。
- 每次推送到 `main` 分支或在 GitHub Actions 页面手动触发 `Build Android Pad APK`，云端会自动跑完单测、生产构建并输出离线安装包 `prism-cube-android-pad-debug.apk`（可直接下载到小米/华为/三星等安卓平板安装）；推送 `v*` 标签还会自动发布至 GitHub Releases。
- 若需在云端输出正式签名版 Release APK / AAB，只需在 GitHub 仓库 Secrets 配置：`ANDROID_KEYSTORE_BASE64`、`ANDROID_KEYSTORE_PASSWORD`、`ANDROID_KEY_ALIAS`、`ANDROID_KEY_PASSWORD`。
- 本地同步前端产物到 Android 工程：
  ```bash
  npm run android:sync
  ```

## 核心功能模块

1. **🎓 星轨学院（Phase 1 四大主线章节）**
   - **Stage 0 · 棱镜觉醒**：68% 骨架爆炸透视内部六轴发光磁核，亲手点击识别单色定锚中心、二色棱块、三色角块。
   - **Stage 1 · 双星引航**：开启 **X-Ray 聚光灯降噪**（屏蔽全部干扰角块），掌握“黄心白瓣小雏菊 → 侧面认亲 180° 翻落白十字”及无提示盲打 Boss 验收。
   - **Stage 2 · 核心律动**：配合 3D 流光轨道与递进五声合成器和弦（C5-E5-G5-C6），练熟唯一核心连招 **「上·勾·下·回」**（右手 `R U R' U'` 与左手镜像 `L' U' L U`），并亲手连打 6 套见证群论周期自动复原。
   - **Stage 3 · 基石归位**：开启底层 **金色六边形保护区护盾**（实时可视化“借道开盾 → 第 4 拍无损闭合”），最终在 100% 全彩无提示状态下独立通关完整第一层！
2. **🎵 律动道场（Trigger Rhythm Dojo）**
   - 针对左右手「上·勾·下·回」、双翼交替与「小鱼公式」的肌肉记忆打桩机，实时统计 `Combo 连击`、`TPS (每秒步数)` 与 `SSS / S / A` 段位结算。
3. **🔗 真魔方双模联动急救舱**
   - **⚡ 3 秒典型卡壳快选**：针对“假十字”、“白角卡底槽翻不过来”、“终局翻角上半截看似散了不敢拧”等 6 大高频痛点一键同步手把手脱困。
   - **🎨 54 格展开图 1:1 克隆急救**：锁定中心块防呆 + 群论扭转角/翻转棱/奇偶性实时物理校验，一键克隆手里真魔方并用「上·勾·下·回」全程带到六面还原。
   - **📡 WebBluetooth 蓝牙智能魔方直连**：支持 Giiker 计客 / 小米智能魔方（含实时 XOR 解密）及 GAN / 魔域 GATT 服务扫描体感同步。
