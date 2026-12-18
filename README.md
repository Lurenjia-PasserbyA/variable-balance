# 变量天平 · Variable Balance

> 第一人称走进明快卡通的 3D 实验室，亲手把变量、砝码和机关放到天平上：同步运算、调整力臂、运行指令，让代数、物理与计算机在同一架天平上保持平衡。

**第一人称 3D 卡通天平解谜游戏**：战役闯关 + 沙盒实验室，本地优先存档。交互手感参考 Source 初代式第一人称物理互动；美术与道具气质参考《我带过的最差一届》的明快卡通风格，**仅参考风格，不参考其玩法，也不使用其角色、场景、UI、图标、音频或文案**。

[![CI & GitHub Pages](https://github.com/Lurenjia-PasserbyA/variable-balance/actions/workflows/ci.yml/badge.svg)](https://github.com/Lurenjia-PasserbyA/variable-balance/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)
[![Rust](https://img.shields.io/badge/core-Rust%20%2B%20WASM-orange.svg)](crates)
[![Web](https://img.shields.io/badge/web-React%20%2B%20Three.js%20%2B%20Vite-19b8a6.svg)](apps/web)

## 在线试玩

**https://lurenjia-passerbya.github.io/variable-balance/**

支持桌面浏览器（键鼠第一人称）与手机 / 平板（触屏或点击站点）。首次加载后 PWA 离线外壳可缓存页面；进度保存在浏览器 `localStorage`。

![主菜单](docs/screenshots/main-menu.png)

## 当前状态：M1 可玩版 ✅

- **首批 16 关**：4 章 × 4 关 —— 代数（L01–L04）、物理（L05–L08）、计算机（L09–L12）、融合（L13–L16）。
- **基础沙盒**：自由摆放砝码 / 变量 / 逻辑门 / 运算块，运行重复程序，保存本地方案，导出 / 导入 `VB1-` 挑战码。
- **本地优先**：自动存档、`.vb-save.json` 导出导入、本地最佳榜（不展示虚假的在线入口，后端适配接口已预留）。
- **第一人称 3D 实验室**（Three.js）：WASD + 鼠标（指针锁定 / 拖动回退）、准星射线交互、`E` 抓取 / 放置 / 使用、`R` 旋转、`Q` 归还、滚轮调力臂或手持距离；天平随力矩倾斜、变量在通关后显影。
- **辅助与无障碍**：辅助操作模式（固定在 4 个站点，按 `1`–`4` 或按钮切换并点击物体）、触屏虚拟摇杆与按钮、可调灵敏度 / FOV / 反转 Y 轴 / 减少动效 / 低画质。
- **Rust 规则引擎**：`crates/core` 用精确有理数计算质量与力矩，13 项 Rust 测试覆盖 16 关参考解、L04 错误顺序、称量分治、提示扣分、撤销重做与沙盒；前端 8 项 Vitest 测试覆盖存档归一化与挑战码。
- **CI / Pages**：GitHub Actions 自动跑 Rust 测试、重建 WASM、Vitest、TypeScript + Vite 构建，并部署 GitHub Pages。

![第一人称实验台](docs/screenshots/gameplay.png)

![通关结算](docs/screenshots/victory.png)

## 核心创意

所有玩法共用同一平衡模型：

\[
\text{左盘总效应} = \text{右盘总效应}
\]

- **代数**：等臂时退化为等式两边相等；在中央同步运算台上对两侧同时施加运算（或演示只改单侧的误解），孤立变量。
- **物理**：变臂时按力矩平衡 \(m \times L\) 判定，用已知砝码称出未知变量的质量。
- **计算机**：AND / NOT 逻辑门给托盘加质量，二进制位权组合砝码，重复程序按“左重则向右加 1 kg”迭代，8 块分治称量用最多 2 次称量找出偏重块。
- **融合**：变量、力臂、逻辑门与程序在同一关卡中协作。

## 操作方式

| 场景 | 操作 |
| --- | --- |
| 第一人称 | `W A S D` 移动，鼠标转动视角（点击画面锁定指针，或按住拖动；`Esc` 释放并暂停），`Space` 跳跃 |
| 抓取与交互 | 准星对准物体或机关，`E` 抓取 / 放置 / 使用；`R` 旋转手持物，`Q` 归还；滚轮调整手持距离；对准力臂旋钮滚轮调整 `±0.5 m` |
| 辅助模式 | 点右上角“辅助：关/开”或按 `H`；底部 1–4 切换「天平全景 / 左盘·砝码架 / 右盘·变量架 / 中央运算台」，直接点击物体交互 |
| 触屏 | 左下虚拟摇杆移动，画面右侧滑动看；右下 `E / R / Q` 按钮；也可用底部站点按钮点击操作 |
| 记录与菜单 | `Tab` 实验记录本；`Esc` 暂停 / 关闭弹层；`P` 快捷提示；`B` 沙盒面板（仅沙盒） |

## 技术架构

```
content/levels/batch-01.json     16 关数据（可校验、可扩展）
crates/core   (vb-core)          Rust 规则引擎：精确 BigRational、16 关 + 沙盒逻辑、计分/提示/撤销重做/视图模型
crates/wasm   (vb-wasm)          wasm-bindgen 封装，输出到 apps/web/src/wasm/pkg
crates/cli    (vb-cli)           M3 占位 CLI：list / validate / view / simulate
apps/web                          Vite + React 18 + TypeScript + Three.js + Zustand + 手写 PWA
.github/workflows/ci.yml         Rust 测试 → WASM 重建 → pnpm 测试/构建 → GitHub Pages 部署
```

- **判定与表现分离**：3D 场景只负责表现和收集动作，质量、力矩、胜负、扣分、显影全部由 Rust 核心计算并返回 `EngineView`，避免“看起来平了就赢了”。
- **Web 端 Three.js 为原生用法**，未引入 React Three Fiber；WASM 通过 `GameSession` JSON 桥与 TypeScript 交互。
- **WASM 版本锁定**：`crates/wasm/Cargo.toml` 与 CI 的 `wasm-bindgen-cli` 均固定为 `0.2.100`。

### 本地开发

环境：Rust（stable + `wasm32-unknown-unknown`）、Node.js 22、pnpm 10+、`wasm-bindgen-cli 0.2.100`。

```bash
# 1. 安装前端依赖
pnpm install

# 2. 运行测试
cargo test --workspace --locked     # Rust：16 关参考解 + 规则/沙盒（13 项）
pnpm test                           # Vitest：存档与挑战码（8 项）

# 3. 启动开发服务器（WASM 产物已随仓库提交，通常不必先重建）
pnpm dev                            # http://localhost:5173

# 4. 修改 Rust 后重建 WASM
bash scripts/build-wasm.sh

# 5. 生产构建与预览
pnpm build
pnpm preview                        # http://localhost:4173

# 6. CLI 检查关卡数据
pnpm cli -- list
pnpm cli -- validate
```

> 本地模拟 GitHub Pages 子路径：`VITE_BASE=/variable-balance/ pnpm build`。

## 关卡与评分

- **16 关**：`L01` 等量初识、`L02` 两边同减、`L03` 两边同除、`L04` 两步化简；`L05` 等臂杠杆、`L06` 半臂配重、`L07` 称未知量、`L08` 多砝码；`L09` 与门、`L10` 二进制、`L11` 条件循环、`L12` 分治查找；`L13` 力矩方程、`L14` 程序校准、`L15` 逻辑联锁、`L16` 终章。
- **计分**：`max(100, 1000 − max(0, 步数 − 目标步数) × 40 − 提示扣分)`，提示按 30 / 70 / 150 逐级扣分；≥850 三星，≥600 二星，其余一星。
- **解锁**：依次完成解锁下一关；完成 L04 解锁沙盒实验室。

## 后续里程碑

1. **M2**：Tauri 2 桌面端（Windows / macOS / Linux，Rust 壳 + WebView）与原生文件存档
2. **M3**：Rust CLI 关卡校验、状态模拟与内容工具完善
3. **M4**：接入云同步与在线排行榜（后端由维护者后期提供）
4. **M5**：持续更新，每批固定新增 16 关（4 章 × 4 关）

完整产品需求见 [docs/PRD.md](docs/PRD.md)，版本变更见 [CHANGELOG.md](CHANGELOG.md)。

## 许可证

本项目采用 [Apache License 2.0](LICENSE) 开源。

---

维护者：Lurenjia-PasserbyA