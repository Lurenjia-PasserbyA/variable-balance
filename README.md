# 变量天平 · Variable Balance

> 把数字、变量和机关放到天平两侧：同步运算、调整力臂、运行指令，让代数、物理与计算机在同一架天平上保持平衡。

一款 **3D 极简仿真风格的泛年龄天平解谜游戏**：战役闯关 + 沙盒实验室，支持本地优先存档，后续扩展桌面端、CLI、云同步与在线排行榜。

## 当前状态

**PRD 评审阶段（M0）——尚未开始代码实现。**

本仓库当前只包含：

- [产品需求文档（PRD v0.1 评审稿）](docs/PRD.md)
- [Apache-2.0 许可证](LICENSE)

评审通过后，将按 PRD 的里程碑依次推进：

1. **M1**：核心规则引擎 + Web/PWA + 首批 16 关 + 基础沙盒 + 本地存档/最佳榜
2. **M2**：Tauri 2 桌面端（Windows / macOS / Linux）与原生文件存档
3. **M3**：CLI 关卡校验与模拟工具
4. **M4**：接入云同步与在线排行榜（后端由维护者后期提供）
5. **M5**：持续更新，每批固定新增 16 关（4 章 × 4 关）

## 核心创意

所有玩法共用同一平衡模型：

\[
\text{左盘总效应} = \text{右盘总效应}
\]

- **代数**：等臂时退化为等式两边相等，通过“两边同时运算”孤立变量。
- **物理**：变臂时使用力矩平衡 \(m \times L\) 判定，用已知力矩称出未知变量。
- **计算机**：AND/NOT 逻辑门、二进制位权、条件/循环指令块，以及用称量做分治查找。
- **融合**：变量、力臂、机关与程序在同一关卡中协作。

## 计划中的技术方案

- TypeScript 单仓库（pnpm workspaces）：`packages/core`（确定性规则引擎）、`packages/content`（关卡数据与校验）
- Web：Vite + React + Three.js（React Three Fiber）+ Zustand + PWA
- 桌面：Tauri 2（复用 Web 构建）
- CLI：Node.js + TypeScript（复用核心规则）
- 测试与交付：Vitest + Playwright + axe-core；GitHub Actions、GitHub Pages、GitHub Releases

## 许可证

本项目采用 [Apache License 2.0](LICENSE)。

---

维护者：Lurenjia-PasserbyA