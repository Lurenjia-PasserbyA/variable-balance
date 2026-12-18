# 变量天平 · Variable Balance

> 第一人称走进明快卡通的 3D 实验室，亲手把变量、砝码和机关放到天平上：同步运算、调整力臂、运行指令，让代数、物理与计算机在同一架天平上保持平衡。

一款**第一人称 3D 卡通风格的泛年龄天平解谜游戏**：战役闯关 + 沙盒实验室，本地优先存档；计划扩展 Tauri 桌面端、Rust CLI、云同步与在线排行榜。交互手感参考 Source 初代式第一人称物理交互；美术与互动气质参考《我带过的最差一届》的明快卡通和夸张道具感，仅参考风格，不参考其玩法，也不复刻其角色、关卡、UI 或其它素材。

## 当前状态

**M1 开发中（Web/PWA 首版）** — PRD 已更新至 v0.2。

当前仓库内容：

- [产品需求文档（PRD v0.2）](docs/PRD.md)
- [Apache-2.0 许可证](LICENSE)

M1 目标：Rust 核心（WASM 供前端调用）+ 第一人称 Three.js 场景 + 首批 16 关 + 基础沙盒 + 本地存档/导出 + 本地最佳榜 + GitHub Pages 试玩。

后续里程碑：

1. **M2**：Tauri 2 桌面端（Windows / macOS / Linux，Rust 壳 + WebView）与原生文件存档
2. **M3**：Rust CLI 关卡校验与状态模拟
3. **M4**：接入云同步与在线排行榜（后端由维护者后期提供）
4. **M5**：持续更新，每批固定新增 16 关（4 章 × 4 关）

## 核心创意

所有玩法共用同一平衡模型：

\[
\text{左盘总效应} = \text{右盘总效应}
\]

- **代数**：等臂时退化为等式两边相等，在中央同步运算台对两侧同时施加运算，孤立变量。
- **物理**：变臂时使用力矩平衡 \(m \times L\) 判定，用已知力矩称出未知变量。
- **计算机**：AND/NOT 逻辑门、二进制位权、条件/循环指令块，以及用称量做分治查找。
- **融合**：变量、力臂、机关与程序在同一关卡中协作。

## 技术方案

- **核心**：Rust（`crates/core`），精确有理数、规则引擎、评分、存档结构与内容校验；通过 `wasm-bindgen` 编译 WASM 供 Web 调用。
- **前端**：Vite + React + TypeScript + Three.js（React Three Fiber）+ Zustand + PWA；第一人称控制器、准星交互与运动学手持物。
- **桌面（M2）**：Tauri 2（Rust 壳 + WebView），复用 `apps/web` 构建。
- **CLI（M3）**：Rust（`crates/cli`），直接复用 `crates/core`。
- **测试与交付**：`cargo test`、`wasm-pack`、Vitest、Playwright、axe-core；GitHub Actions、GitHub Pages、GitHub Releases。

## 许可证

本项目采用 [Apache License 2.0](LICENSE)。

---

维护者：Lurenjia-PasserbyA