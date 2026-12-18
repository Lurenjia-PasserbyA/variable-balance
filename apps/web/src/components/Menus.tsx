import { useMemo, useRef, useState } from 'react';
import { useAppStore } from '../game/store';
import { listLevels } from '../game/engine';
import {
  downloadText,
  exportSaveJson,
  formatTime,
  parseImportedSave,
} from '../game/save';
import type { SaveData } from '../types';
import { SettingsControls, Stars } from './ui';

const CHAPTER_CLASS = ['ch-0', 'ch-1', 'ch-2', 'ch-3'];
const CHAPTER_EMOJI = ['∑', '◇', '⌘', '∞'];

export function SaveDataTools() {
  const save = useAppStore((s) => s.save);
  const replaceSave = useAppStore((s) => s.replaceSave);
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const handleExport = () => {
    try {
      const date = new Date().toISOString().slice(0, 10);
      downloadText(`variable-balance-save-${date}.vb-save.json`, exportSaveJson(save));
      setMsg('已导出存档文件（.vb-save.json）。');
    } catch {
      setMsg('导出失败：浏览器阻止了下载。');
    }
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const data: SaveData = parseImportedSave(text);
      replaceSave(data);
      setMsg(`导入成功：${Object.keys(data.records).length} 个关卡记录，${data.designs.length} 个沙盒方案。`);
    } catch (err) {
      setMsg(`导入失败：${err instanceof Error ? err.message : '文件内容不合法'}`);
    }
  };

  return (
    <div className="save-tools">
      <button type="button" className="btn small" onClick={handleExport}>
        导出存档
      </button>
      <button type="button" className="btn small" onClick={() => fileRef.current?.click()}>
        导入存档
      </button>
      <input
        ref={fileRef}
        type="file"
        accept=".json,application/json,.vb-save.json"
        hidden
        onChange={(e) => {
          void handleFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      {msg && (
        <span className="save-msg" role="status">
          {msg}
        </span>
      )}
    </div>
  );
}

export function MainMenu() {
  const save = useAppStore((s) => s.save);
  const setScreen = useAppStore((s) => s.setScreen);
  const startLevel = useAppStore((s) => s.startLevel);
  const startSandbox = useAppStore((s) => s.startSandbox);
  const levels = useMemo(() => listLevels(), []);
  const completed = levels.filter((l) => save.records[l.id]).length;
  const firstOpen = levels.find((l) => !save.records[l.id]) ?? levels[0];
  const sandboxUnlocked = Boolean(save.records['L04']);
  const totalStars = Object.values(save.records).reduce((a, r) => a + r.stars, 0);

  return (
    <div className="screen menu-screen">
      <div className="bg-bubble b1" />
      <div className="bg-bubble b2" />
      <div className="bg-bubble b3" />
      <header className="hero">
        <div className="hero-logo-wrap">
          <img className="hero-logo" src={`${import.meta.env.BASE_URL}icon.svg`} alt="变量天平图标" />
        </div>
        <div className="hero-copy">
          <div className="eyebrow">第一人称 3D 卡通实验室 · M1 可玩版</div>
          <h1>
            变量天平 <span className="title-en">Variable Balance</span>
          </h1>
          <p className="hero-lead">
            走进明快卡通的实验室，亲手把变量、砝码、逻辑门和程序块放上天平。
            <br />
            代数、物理与计算机，在同一架天平上保持平衡。
          </p>
          <div className="tag-row">
            <span className="tag t0">代数 · 等式</span>
            <span className="tag t1">物理 · 力矩</span>
            <span className="tag t2">计算机 · 逻辑</span>
            <span className="tag t3">融合 · 终章</span>
          </div>
        </div>
      </header>

      <section className="menu-grid" aria-label="主菜单">
        <button type="button" className="menu-card primary" onClick={() => startLevel(completed > 0 && completed < levels.length ? firstOpen.id : 'L01')}>
          <span className="card-badge">▶</span>
          <span className="card-title">{completed > 0 && completed < levels.length ? '继续战役' : '开始战役'}</span>
          <span className="card-sub">
            {completed > 0 ? `已完成 ${completed} / ${levels.length} 关 · ${totalStars} / 48 星` : '从 L01 等量初识开始'}
          </span>
        </button>
        <button type="button" className="menu-card" onClick={() => setScreen('levels')}>
          <span className="card-badge">▦</span>
          <span className="card-title">选择关卡</span>
          <span className="card-sub">4 章 × 4 关 · 代数 / 物理 / 计算机 / 融合</span>
        </button>
        <button type="button" className="menu-card" disabled={!sandboxUnlocked} onClick={() => startSandbox()}>
          <span className="card-badge">⚗</span>
          <span className="card-title">沙盒实验室</span>
          <span className="card-sub">{sandboxUnlocked ? `自由搭建 · ${save.designs.length} 个本地方案` : '完成 L04「两步化简」后解锁'}</span>
        </button>
        <button type="button" className="menu-card" onClick={() => setScreen('leaderboard')}>
          <span className="card-badge">★</span>
          <span className="card-title">本地最佳榜</span>
          <span className="card-sub">仅本设备成绩 · 云同步接口已预留</span>
        </button>
        <button type="button" className="menu-card" onClick={() => setScreen('settings')}>
          <span className="card-badge">⚙</span>
          <span className="card-title">设置与数据</span>
          <span className="card-sub">辅助操作 · 灵敏度 · 画质 · 存档导入导出</span>
        </button>
        <a className="menu-card link-card" href="https://github.com/Lurenjia-PasserbyA/variable-balance" target="_blank" rel="noreferrer">
          <span className="card-badge">↗</span>
          <span className="card-title">GitHub 开源仓库</span>
          <span className="card-sub">Lurenjia-PasserbyA / variable-balance</span>
        </a>
      </section>

      <div className="menu-bottom">
        <SaveDataTools />
        <div className="menu-note">
          v0.2.0 · M1 · Apache-2.0 · 交互手感参考 Source 初代式第一人称物理互动；美术气质参考《我带过的最差一届》，仅参考风格，不复刻其玩法或素材。
        </div>
      </div>
    </div>
  );
}

export function LevelSelect() {
  const save = useAppStore((s) => s.save);
  const setScreen = useAppStore((s) => s.setScreen);
  const startLevel = useAppStore((s) => s.startLevel);
  const startSandbox = useAppStore((s) => s.startSandbox);
  const levels = useMemo(() => listLevels(), []);
  const completed = levels.filter((l) => save.records[l.id]).length;
  const totalStars = Object.values(save.records).reduce((a, r) => a + r.stars, 0);
  const sandboxUnlocked = Boolean(save.records['L04']);
  const chapters = Array.from(new Set(levels.map((l) => l.chapterIndex)));

  return (
    <div className="screen sub-screen">
      <header className="sub-header">
        <button type="button" className="btn ghost" onClick={() => setScreen('menu')}>
          ← 主菜单
        </button>
        <div className="sub-title">
          <div className="eyebrow">战役 · 首批 16 关</div>
          <h1>选择关卡</h1>
        </div>
        <div className="progress-pill">
          <b>{completed} / 16</b> 关 · <b>{totalStars} / 48</b> ★
        </div>
      </header>

      <main className="level-groups">
        {chapters.map((chapterIndex) => {
          const chapterLevels = levels.filter((l) => l.chapterIndex === chapterIndex);
          return (
            <section key={chapterIndex} className={`chapter-block ${CHAPTER_CLASS[chapterIndex]}`}>
              <div className="chapter-heading">
                <span className="chapter-icon">{CHAPTER_EMOJI[chapterIndex]}</span>
                <h2>第 {chapterIndex + 1} 章 · {chapterLevels[0]?.chapter}</h2>
                <span className="chapter-desc">
                  {chapterIndex === 0 && '天平 = 等式，两边同时做同样的运算。'}
                  {chapterIndex === 1 && '力矩 = 质量 × 力臂，用已知称出未知。'}
                  {chapterIndex === 2 && '逻辑门、位权、循环与分治称量。'}
                  {chapterIndex === 3 && '变量、力臂、逻辑门与程序一起校准。'}
                </span>
              </div>
              <div className="level-grid">
                {chapterLevels.map((level) => {
                  const globalIdx = levels.findIndex((l) => l.id === level.id);
                  const record = save.records[level.id];
                  const prev = globalIdx > 0 ? levels[globalIdx - 1] : null;
                  const unlocked = !prev || Boolean(save.records[prev.id]);
                  return (
                    <button
                      key={level.id}
                      type="button"
                      className={`level-card ${record ? 'done' : ''} ${unlocked ? '' : 'locked'}`}
                      disabled={!unlocked}
                      onClick={() => startLevel(level.id)}
                    >
                      <div className="level-card-top">
                        <span className="level-id">{level.id}</span>
                        {record ? <Stars count={record.stars} /> : unlocked ? <span className="level-state">可挑战</span> : <span className="level-state">未解锁</span>}
                      </div>
                      <h3>{level.title}</h3>
                      <p>{level.objective}</p>
                      <div className="level-meta">
                        <span>目标步数 {level.par}</span>
                        {record ? (
                          <span className="best">
                            最佳 {record.score} 分 · {formatTime(record.timeMs)}
                          </span>
                        ) : (
                          <span>{unlocked ? '尚无本地记录' : '先完成上一关'}</span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}

        <section className="chapter-block sandbox-block">
          <div className="chapter-heading">
            <span className="chapter-icon">∞</span>
            <h2>沙盒实验室</h2>
            <span className="chapter-desc">没有唯一答案；自由摆放变量、砝码、AND / NOT、运算块与重复程序，保存方案并导出挑战码。</span>
          </div>
          <button type="button" className="sandbox-entry" disabled={!sandboxUnlocked} onClick={() => startSandbox()}>
            <div>
              <h3>{sandboxUnlocked ? '进入沙盒实验室' : '沙盒尚未解锁'}</h3>
              <p>{sandboxUnlocked ? '6 类物体 + 2 个逻辑门 + 可调重复程序 · 支持 VB1 挑战码本地导入导出' : '完成 L04「两步化简」后自动解锁。'}</p>
            </div>
            <span className="enter-arrow">→</span>
          </button>
        </section>
      </main>
    </div>
  );
}

export function Leaderboard() {
  const save = useAppStore((s) => s.save);
  const setScreen = useAppStore((s) => s.setScreen);
  const levels = useMemo(() => listLevels(), []);
  const rows = Object.values(save.records).sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.stars !== a.stars) return b.stars - a.stars;
    return a.timeMs - b.timeMs;
  });

  return (
    <div className="screen sub-screen">
      <header className="sub-header">
        <button type="button" className="btn ghost" onClick={() => setScreen('menu')}>
          ← 主菜单
        </button>
        <div className="sub-title">
          <div className="eyebrow">LOCAL LEADERBOARD</div>
          <h1>本地最佳榜</h1>
        </div>
        <div className="progress-pill">仅本设备 · {rows.length} 条记录</div>
      </header>
      <main className="leaderboard-wrap">
        <p className="panel-note">
          这里只展示当前浏览器里的个人最佳成绩。在线排行榜需要后端提供后才能开放，M1 不展示虚假的在线入口；存档适配层与接口文档已预留。
        </p>
        {rows.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">★</div>
            <h3>还没有本地成绩</h3>
            <p>完成任意一关后，最佳得分、星级、步数和时间会记录在这里。</p>
            <button type="button" className="btn accent" onClick={() => setScreen('levels')}>
              去选择关卡
            </button>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="leader-table">
              <thead>
                <tr>
                  <th>排名</th>
                  <th>关卡</th>
                  <th>星级</th>
                  <th>得分</th>
                  <th>步数</th>
                  <th>用时</th>
                  <th>完成时间</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => {
                  const level = levels.find((l) => l.id === r.levelId);
                  return (
                    <tr key={r.levelId}>
                      <td>
                        <span className={`rank-badge rank-${i + 1}`}>{i + 1}</span>
                      </td>
                      <td>
                        <strong>{r.levelId}</strong> · {level?.title ?? '未知关卡'}
                        <small>{level?.chapter}</small>
                      </td>
                      <td>
                        <Stars count={r.stars} />
                      </td>
                      <td>
                        <b className="score-num">{r.score}</b>
                      </td>
                      <td>{r.moves}</td>
                      <td>{formatTime(r.timeMs)}</td>
                      <td>{new Date(r.completedAt).toLocaleDateString('zh-CN')}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  );
}

export function SettingsScreen() {
  const save = useAppStore((s) => s.save);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const resetSave = useAppStore((s) => s.resetSave);
  const setScreen = useAppStore((s) => s.setScreen);
  const [msg, setMsg] = useState<string | null>(null);

  return (
    <div className="screen sub-screen">
      <header className="sub-header">
        <button type="button" className="btn ghost" onClick={() => setScreen('menu')}>
          ← 主菜单
        </button>
        <div className="sub-title">
          <div className="eyebrow">SETTINGS &amp; DATA</div>
          <h1>设置与数据</h1>
        </div>
      </header>
      <main className="settings-layout">
        <section className="panel-card">
          <h2>游玩与辅助</h2>
          <SettingsControls settings={save.settings} onChange={updateSettings} />
        </section>
        <section className="panel-card">
          <h2>本地存档</h2>
          <p className="panel-note">
            进度、设置、最佳榜和沙盒方案会自动保存在当前浏览器（localStorage，键名 <code>vb-save-v1</code>）。导出的存档可跨浏览器/设备迁移；未来桌面端（Tauri 2）将使用真实本地文件。
          </p>
          <SaveDataTools />
          <div className="danger-zone">
            <h3>危险操作</h3>
            <button
              type="button"
              className="btn danger"
              onClick={() => {
                if (window.confirm('确定要清空本地进度、最佳成绩和沙盒方案吗？此操作不可撤销。')) {
                  resetSave();
                  setMsg('本地存档已清空。');
                }
              }}
            >
              重置本地存档
            </button>
            {msg && (
              <span className="save-msg" role="status">
                {msg}
              </span>
            )}
          </div>
        </section>
        <section className="panel-card">
          <h2>关于</h2>
          <p className="panel-note">
            变量天平 · Variable Balance v0.2.0（M1 可玩版）。Rust 核心经 WASM 驱动全部规则；TypeScript + Three.js 负责第一人称 3D 实验室与界面。Apache-2.0 开源。
          </p>
          <div className="about-links">
            <a className="btn small" href="https://github.com/Lurenjia-PasserbyA/variable-balance" target="_blank" rel="noreferrer">
              GitHub 仓库
            </a>
            <a className="btn small" href="https://github.com/Lurenjia-PasserbyA/variable-balance/blob/main/docs/PRD.md" target="_blank" rel="noreferrer">
              阅读 PRD
            </a>
          </div>
          <p className="fine-print">
            风格说明：第一人称交互手感参考 Source 初代式物理互动；美术与道具气质参考《我带过的最差一届》的明快卡通风格，仅参考风格与操作反馈，不参考其玩法，不使用其角色、场景、UI、图标、音频或文案。
          </p>
        </section>
      </main>
    </div>
  );
}