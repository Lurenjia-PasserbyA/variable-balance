import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { GameSession, initEngine, listLevels } from '../game/engine';
import {
  decodeChallenge,
  encodeChallenge,
  formatTime,
} from '../game/save';
import { useAppStore } from '../game/store';
import { GameScene } from '../three/GameScene';
import type { BestRecord, EngineView, GameAction, SandboxDesign } from '../types';
import { SettingsControls, Stars } from './ui';

const STATIONS = ['天平全景', '左盘 · 砝码架', '右盘 · 变量架', '中央运算台'];

interface VictoryInfo {
  levelId: string;
  title: string;
  score: number;
  stars: number;
  moves: number;
  par: number;
  timeMs: number;
  isNewBest: boolean;
  revealed: Record<string, string>;
  nextLevelId: string | null;
  isLast: boolean;
}

function fmtNum(n: number): string {
  if (Number.isInteger(n)) return String(n);
  return n.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

function blurActive(): void {
  const el = document.activeElement as HTMLElement | null;
  if (el && typeof el.blur === 'function') el.blur();
}

export function GameScreen({ levelId, sandbox }: { levelId: string; sandbox: boolean }) {
  const settings = useAppStore((s) => s.save.settings);
  const designs = useAppStore((s) => s.save.designs);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const recordResult = useAppStore((s) => s.recordResult);
  const saveDesign = useAppStore((s) => s.saveDesign);
  const deleteDesign = useAppStore((s) => s.deleteDesign);
  const startLevel = useAppStore((s) => s.startLevel);
  const setScreen = useAppStore((s) => s.setScreen);

  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<GameScene | null>(null);
  const sessionRef = useRef<GameSession | null>(null);
  const actionsLogRef = useRef<GameAction[]>([]);
  const viewRef = useRef<EngineView | null>(null);
  const dispatchRef = useRef<(action: GameAction) => void>(() => undefined);
  const startTimeRef = useRef<number>(Date.now());
  const solvedRef = useRef(false);

  const [view, setViewState] = useState<EngineView | null>(null);
  const [prompt, setPrompt] = useState<string | null>(null);
  const [introOpen, setIntroOpen] = useState(true);
  const [paused, setPaused] = useState(false);
  const [hintOpen, setHintOpen] = useState(false);
  const [notebookOpen, setNotebookOpen] = useState(false);
  const [weighOpen, setWeighOpen] = useState(false);
  const [sandboxOpen, setSandboxOpen] = useState(false);
  const [victory, setVictory] = useState<VictoryInfo | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [toast, setToast] = useState<{ text: string; kind: 'ok' | 'err' } | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);

  const isTouch = useMemo(
    () =>
      typeof window !== 'undefined' &&
      ('ontouchstart' in window || navigator.maxTouchPoints > 0 || window.matchMedia('(pointer: coarse)').matches),
    [],
  );

  const applyView = useCallback(
    (next: EngineView) => {
      viewRef.current = next;
      setViewState(next);
      sceneRef.current?.updateView(next);
      if (next.isSolved && !solvedRef.current) {
        solvedRef.current = true;
        const timeMs = Math.max(0, Date.now() - startTimeRef.current);
        setElapsedMs(timeMs);
        const rec: BestRecord = {
          levelId: next.level.id,
          score: next.score,
          stars: next.stars,
          moves: next.state.moves,
          timeMs,
          completedAt: new Date().toISOString(),
        };
        const isNewBest = next.level.isSandbox ? false : recordResult(rec);
        const all = listLevels();
        const idx = all.findIndex((l) => l.id === next.level.id);
        const nextLevel = idx >= 0 && idx < all.length - 1 ? all[idx + 1] : null;
        setVictory({
          levelId: next.level.id,
          title: next.level.title,
          score: next.score,
          stars: next.stars,
          moves: next.state.moves,
          par: next.level.par,
          timeMs,
          isNewBest,
          revealed: { ...next.state.revealed },
          nextLevelId: nextLevel?.id ?? null,
          isLast: idx === all.length - 1,
        });
        setWeighOpen(false);
        setHintOpen(false);
        setNotebookOpen(false);
        setSandboxOpen(false);
        setPaused(false);
        setPrompt(null);
      }
    },
    [recordResult],
  );

  const dispatchAction = useCallback(
    (action: GameAction) => {
      const sess = sessionRef.current;
      if (!sess) return;
      const before = viewRef.current;
      const next = sess.action(action);
      if (next.level.isSandbox) {
        const changed = before ? JSON.stringify(before.state) !== JSON.stringify(next.state) : true;
        if (changed) actionsLogRef.current.push(action);
      }
      applyView(next);
    },
    [applyView],
  );
  dispatchRef.current = dispatchAction;

  // Create WASM session + Three.js scene for the level.
  useEffect(() => {
    let cancelled = false;
    setBootError(null);
    setViewState(null);
    setPrompt(null);
    setVictory(null);
    setIntroOpen(true);
    setPaused(false);
    setHintOpen(false);
    setNotebookOpen(false);
    setWeighOpen(false);
    setSandboxOpen(false);
    setToast(null);
    setElapsedMs(0);
    actionsLogRef.current = [];
    solvedRef.current = false;
    startTimeRef.current = Date.now();

    initEngine()
      .then(() => {
        if (cancelled || !hostRef.current) return;
        const sess = new GameSession(levelId);
        const initial = sess.view();
        sessionRef.current = sess;
        const scene = new GameScene(hostRef.current, useAppStore.getState().save.settings, {
          getView: () => viewRef.current,
          onAction: (action) => dispatchRef.current(action),
          onPrompt: (p) => setPrompt(p),
          onPause: () => setPaused(true),
          onOpenWeigh: () => setWeighOpen(true),
        });
        sceneRef.current = scene;
        scene.setInputEnabled(false);
        viewRef.current = initial;
        setViewState(initial);
        scene.updateView(initial);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          const raw = err instanceof Error ? err.message : '引擎加载失败';
          setBootError(
            /webgl/i.test(raw)
              ? '浏览器未能创建 WebGL 3D 画面。请开启硬件加速，或换用支持 WebGL 的 Chrome / Edge / Firefox / Safari 后重试。'
              : raw,
          );
        }
      });

    return () => {
      cancelled = true;
      sceneRef.current?.dispose();
      sceneRef.current = null;
      sessionRef.current?.dispose();
      sessionRef.current = null;
      viewRef.current = null;
    };
  }, [levelId]);

  useEffect(() => {
    sceneRef.current?.applySettings(settings);
  }, [settings]);

  const anyOverlay = introOpen || paused || hintOpen || notebookOpen || weighOpen || sandboxOpen || victory !== null;

  useEffect(() => {
    sceneRef.current?.setInputEnabled(!anyOverlay);
  }, [anyOverlay]);

  useEffect(() => {
    if (introOpen || victory) return;
    const timer = window.setInterval(() => {
      if (viewRef.current && !viewRef.current.isSolved) {
        setElapsedMs(Date.now() - startTimeRef.current);
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [introOpen, victory]);

  useEffect(() => {
    if (!view) return;
    if (view.error) {
      setToast({ text: view.error, kind: 'err' });
    } else if (view.message) {
      setToast({ text: view.message, kind: 'ok' });
    } else {
      return;
    }
    const t = window.setTimeout(() => setToast(null), 3400);
    return () => window.clearTimeout(t);
  }, [view]);

  const showHint = useCallback(() => {
    const sess = sessionRef.current;
    const current = viewRef.current;
    if (!sess || !current || current.level.isSandbox) return;
    if (current.hintIndex >= current.level.hintsTotal) return;
    const next = sess.hint();
    setPaused(false);
    applyView(next);
    if (!next.error) setHintOpen(true);
  }, [applyView]);

  const handleReset = useCallback(() => {
    const sess = sessionRef.current;
    if (!sess) return;
    const next = sess.reset();
    actionsLogRef.current = [];
    solvedRef.current = false;
    startTimeRef.current = Date.now();
    setElapsedMs(0);
    setVictory(null);
    setPaused(false);
    setHintOpen(false);
    setNotebookOpen(false);
    setWeighOpen(false);
    setSandboxOpen(false);
    applyView(next);
    blurActive();
  }, [applyView]);

  const handleUndo = useCallback(() => {
    if (sandbox) return;
    const sess = sessionRef.current;
    if (!sess) return;
    solvedRef.current = false;
    setVictory(null);
    applyView(sess.undo());
  }, [applyView, sandbox]);

  const handleRedo = useCallback(() => {
    if (sandbox) return;
    const sess = sessionRef.current;
    if (!sess) return;
    solvedRef.current = false;
    applyView(sess.redo());
  }, [applyView, sandbox]);

  const beginLevel = () => {
    blurActive();
    startTimeRef.current = Date.now();
    setElapsedMs(0);
    setIntroOpen(false);
  };

  const toggleAux = () => {
    const next = !settings.auxiliary;
    updateSettings({ auxiliary: next });
    if (next) sceneRef.current?.setStation(0);
    blurActive();
  };

  const loadSandboxActions = useCallback(
    (actions: GameAction[]): string => {
      try {
        const old = sessionRef.current;
        const sess = new GameSession('sandbox');
        const fresh = sess.view();
        actionsLogRef.current = [];
        let v = fresh;
        for (const a of actions) {
          v = sess.action(a);
          actionsLogRef.current.push(a);
        }
        // If a saved action list leaves something in hand, return it to its rack for a clean start.
        if (v.state.held) {
          const normalized: GameAction = { type: 'return_home' };
          v = sess.action(normalized);
          actionsLogRef.current.push(normalized);
        }
        sessionRef.current = sess;
        old?.dispose();
        solvedRef.current = false;
        setVictory(null);
        setPaused(false);
        setIntroOpen(false);
        setWeighOpen(false);
        setHintOpen(false);
        startTimeRef.current = Date.now();
        setElapsedMs(0);
        viewRef.current = v;
        setViewState(v);
        sceneRef.current?.updateView(v);
        return `已载入沙盒方案（${actions.length} 个动作）。`;
      } catch (err) {
        return `载入失败：${err instanceof Error ? err.message : '挑战码不合法'}`;
      }
    },
    [],
  );

  const loadSandboxCode = useCallback(
    (code: string): string => {
      try {
        const challenge = decodeChallenge(code);
        return loadSandboxActions(challenge.actions);
      } catch (err) {
        return `导入失败：${err instanceof Error ? err.message : '挑战码不合法'}`;
      }
    },
    [loadSandboxActions],
  );

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || target?.isContentEditable) return;
      const key = e.key.toLowerCase();
      if (key === 'escape') {
        if (victory || introOpen) return;
        if (hintOpen) {
          e.preventDefault();
          setHintOpen(false);
          blurActive();
          return;
        }
        if (weighOpen) {
          e.preventDefault();
          setWeighOpen(false);
          blurActive();
          return;
        }
        if (sandboxOpen) {
          e.preventDefault();
          setSandboxOpen(false);
          blurActive();
          return;
        }
        if (notebookOpen) {
          e.preventDefault();
          setNotebookOpen(false);
          blurActive();
          return;
        }
        e.preventDefault();
        setPaused((p) => !p);
        blurActive();
        return;
      }
      if (key === 'tab') {
        if (victory || introOpen) return;
        e.preventDefault();
        if (paused || hintOpen || weighOpen || sandboxOpen) return;
        setNotebookOpen((o) => !o);
        blurActive();
        return;
      }
      if (key === 'p') {
        if (!anyOverlay && !victory) {
          e.preventDefault();
          showHint();
        }
        return;
      }
      if (key === 'b' && sandbox) {
        if (!victory && !introOpen) {
          e.preventDefault();
          setPaused(false);
          setHintOpen(false);
          setNotebookOpen(false);
          setWeighOpen(false);
          setSandboxOpen((o) => !o);
          blurActive();
        }
        return;
      }
      if (key === 'h') {
        if (!introOpen && !victory) {
          e.preventDefault();
          toggleAux();
        }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [victory, introOpen, hintOpen, weighOpen, sandboxOpen, notebookOpen, paused, anyOverlay, sandbox, showHint]);

  return (
    <div className="game-root" data-reduced={settings.reduceMotion ? 'true' : 'false'} data-touch={isTouch ? 'true' : 'false'}>
      <div ref={hostRef} className="scene-host" aria-label="第一人称 3D 实验室" />

      {!view && (
        <div className="game-loading">
          <div className="loading-card">
            <div className="loading-spinner" />
            <h2>{bootError ? '实验室启动失败' : '正在搭建实验室…'}</h2>
            {bootError && (
              <>
                <p>{bootError}</p>
                <button type="button" className="btn accent" onClick={() => setScreen('menu')}>
                  返回主菜单
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {view && !anyOverlay && (
        <>
          <div className="crosshair" aria-hidden="true">
            <span />
          </div>
          {prompt && (
            <div className="prompt-pill" role="status" aria-live="polite">
              <kbd>E</kbd>
              <span>{prompt.replace(/^E\s*/, '')}</span>
            </div>
          )}
        </>
      )}

      {view && !anyOverlay && (
        <div className="hud-wrap">
          <div className="hud-top">
            <div className="hud-left">
              <button type="button" className="hud-btn menu-btn" onClick={() => setPaused(true)}>
                ☰ 菜单
              </button>
              <div className="level-chip">
                <small>{view.level.chapter} · {view.level.isSandbox ? 'SANDBOX' : view.level.id}</small>
                <strong>{view.level.title}</strong>
              </div>
            </div>

            <div className={`balance-hud ${view.balance.balanced ? 'balanced' : ''}`} aria-label="天平读数">
              <div className="bal-side left">
                <span className="bal-tag">左</span>
                <div>
                  <b>{fmtNum(view.balance.leftMass)} kg</b>
                  <small>× {view.balance.leftArm.toFixed(1)} m = {fmtNum(view.balance.leftTorque)}</small>
                </div>
              </div>
              <div className="bal-status">
                {view.balance.balanced ? (
                  <span className="status-pill ok">平衡</span>
                ) : (
                  <span className="status-pill tip">{view.balance.diff > 0 ? '左重' : '右重'}</span>
                )}
              </div>
              <div className="bal-side right">
                <div>
                  <b>{fmtNum(view.balance.rightMass)} kg</b>
                  <small>× {view.balance.rightArm.toFixed(1)} m = {fmtNum(view.balance.rightTorque)}</small>
                </div>
                <span className="bal-tag">右</span>
              </div>
            </div>

            <div className="hud-right">
              <div className="stat-pill" title="步数 / 目标步数">
                <small>步数</small>
                <b>
                  {view.state.moves}
                  <em>/{view.level.par}</em>
                </b>
              </div>
              <div className="stat-pill" title="实时得分">
                <small>得分</small>
                <b className="score-live">{view.score}</b>
              </div>
              <div className="stat-pill tiny">
                <small>用时</small>
                <b>{formatTime(elapsedMs)}</b>
              </div>
              <div className="hud-stars" title="星级">
                <Stars count={view.stars} />
              </div>
            </div>
          </div>

          <div className="hud-second">
            <div className="objective-pill">
              <span className="obj-label">目标</span>
              <span>{view.level.objective}</span>
              {Object.keys(view.state.revealed).length > 0 && (
                <span className="reveal-badge">
                  {Object.entries(view.state.revealed)
                    .map(([k, v]) => `${k} = ${v}`)
                    .join(' · ')}
                </span>
              )}
            </div>
            <div className="hud-actions">
              {!sandbox && (
                <>
                  <button type="button" className="hud-btn" disabled={!view.canUndo} onClick={handleUndo} title="撤销上一步">
                    ↶ 撤销
                  </button>
                  <button type="button" className="hud-btn" disabled={!view.canRedo} onClick={handleRedo} title="重做">
                    ↷ 重做
                  </button>
                  <button
                    type="button"
                    className="hud-btn hint-btn"
                    disabled={view.hintIndex >= view.level.hintsTotal || view.level.hintsTotal === 0}
                    onClick={showHint}
                    title="打开下一条提示并扣分"
                  >
                    提示 −{view.level.hintCosts[view.hintIndex] ?? 150}
                  </button>
                </>
              )}
              {view.level.hasWeigh && (
                <button type="button" className="hud-btn weigh-btn" onClick={() => setWeighOpen(true)}>
                  称量面板 ({view.state.weigh?.used ?? 0}/2)
                </button>
              )}
              <button type="button" className="hud-btn" onClick={() => setNotebookOpen(true)} title="实验记录本 (Tab)">
                记录本
              </button>
              {sandbox && (
                <button type="button" className="hud-btn accent" onClick={() => setSandboxOpen(true)} title="沙盒面板 (B)">
                  沙盒面板
                </button>
              )}
              <button type="button" className={`hud-btn aux-btn ${settings.auxiliary ? 'active' : ''}`} onClick={toggleAux} title="辅助操作模式 (H)">
                辅助：{settings.auxiliary ? '开' : '关'}
              </button>
            </div>
          </div>

          {view.hintText && (
            <div className="hint-ribbon">
              <b>提示</b>
              <span>{view.hintText}</span>
            </div>
          )}

          {toast && (
            <div className={`toast ${toast.kind}`} role="status" aria-live="polite">
              {toast.text}
            </div>
          )}

          {view.state.held && (
            <div className="held-chip">
              <span>手中</span>
              <strong>
                {view.state.items.find((it) => it.id === view.state.held)?.label ?? '物体'}
              </strong>
              <small>E 放置/使用 · Q 归还 · R 旋转 · 滚轮调远近</small>
            </div>
          )}

          {(settings.auxiliary || isTouch) && (
            <div className="station-bar" aria-label="站点快捷移动">
              {STATIONS.map((name, i) => (
                <button key={name} type="button" className="station-btn" onClick={() => { sceneRef.current?.setStation(i); blurActive(); }}>
                  <kbd>{i + 1}</kbd>
                  {name}
                </button>
              ))}
            </div>
          )}

          {!isTouch && (
            <div className="controls-legend">
              <span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 移动</span>
              <span><kbd>E</kbd> 抓取 / 放置 / 使用</span>
              <span><kbd>R</kbd> 旋转</span>
              <span><kbd>Q</kbd> 归还</span>
              <span><kbd>Tab</kbd> 记录本</span>
              <span><kbd>H</kbd> 辅助模式</span>
            </div>
          )}

          {isTouch && (
            <>
              <Joystick onMove={(x, y) => sceneRef.current?.setTouchMove(x, y)} />
              <div className="touch-actions">
                <button type="button" className="touch-btn small" onClick={() => sceneRef.current?.rotateHeld()} aria-label="旋转手中物体">
                  R
                </button>
                <button type="button" className="touch-btn small" onClick={() => sceneRef.current?.dropHeld()} aria-label="归还手中物体">
                  Q
                </button>
                <button type="button" className="touch-btn big" onClick={() => { sceneRef.current?.interactFromButton(); blurActive(); }} aria-label="交互">
                  E
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {view && introOpen && (
        <div className="modal-backdrop">
          <div className="intro-card">
            <div className="intro-top">
              <span className="chapter-pill">{view.level.chapter}</span>
              <span className="intro-id">{view.level.isSandbox ? 'SANDBOX' : `${view.level.id} / ${listLevels().length}`}</span>
            </div>
            <h1>{view.level.title}</h1>
            <p className="intro-story">{view.level.story}</p>
            <div className="intro-objective">
              <span>实验目标</span>
              <strong>{view.level.objective}</strong>
            </div>
            {!view.level.isSandbox && (
              <div className="intro-meta">
                <span>目标步数 <b>{view.level.par}</b></span>
                <span>基础 1000 分 · 超出目标步数每步 −40</span>
                <span>提示按等级扣 30 / 70 / 150</span>
              </div>
            )}
            <div className="intro-controls">
              <b>怎么操作</b>
              {isTouch ? (
                <p>
                  触屏：左下虚拟摇杆移动，在画面右侧滑动转动视角，右下 <kbd>E</kbd> 抓取/放置/使用，<kbd>R</kbd> 旋转，<kbd>Q</kbd> 归还；
                  也可以直接点底部 1–4 站点按钮并点选物体，免去走动。
                </p>
              ) : (
                <p>
                  第一人称：<kbd>WASD</kbd> 移动，鼠标看，<kbd>E</kbd> 抓取/放置/使用，<kbd>R</kbd> 旋转，<kbd>Q</kbd> 归还，滚轮调整手持距离或力臂。
                  怕晕可以点右上角“辅助：关”或进设置打开“辅助操作模式”，用 1–4 站点和点击完成实验。
                </p>
              )}
            </div>
            <button type="button" className="btn accent big" onClick={beginLevel}>
              {view.level.isSandbox ? '进入沙盒' : '开始实验'}
            </button>
          </div>
        </div>
      )}

      {view && paused && (
        <div className="modal-backdrop">
          <div className="pause-card">
            <div className="pause-head">
              <div>
                <div className="eyebrow">PAUSED</div>
                <h2>{view.level.title}</h2>
              </div>
              <button type="button" className="btn ghost" onClick={() => { setPaused(false); blurActive(); }}>
                继续实验
              </button>
            </div>
            <div className="pause-grid">
              <div className="pause-col">
                <div className="panel-note">{view.level.objective}</div>
                <div className="pause-actions">
                  <button type="button" className="btn" onClick={handleReset}>
                    重置{view.level.isSandbox ? '沙盒' : '关卡'}
                  </button>
                  {!sandbox && (
                    <>
                      <button
                        type="button"
                        className="btn"
                        disabled={view.hintIndex >= view.level.hintsTotal}
                        onClick={() => {
                          showHint();
                          blurActive();
                        }}
                      >
                        查看提示（−{view.level.hintCosts[view.hintIndex] ?? 150} 分）
                      </button>
                      <button type="button" className="btn" disabled={!view.canUndo} onClick={handleUndo}>
                        撤销上一步
                      </button>
                      <button type="button" className="btn" disabled={!view.canRedo} onClick={handleRedo}>
                        重做
                      </button>
                    </>
                  )}
                  {sandbox && (
                    <button type="button" className="btn accent" onClick={() => { setPaused(false); setSandboxOpen(true); blurActive(); }}>
                      打开沙盒面板
                    </button>
                  )}
                  <button type="button" className="btn ghost" onClick={() => setScreen('levels')}>
                    返回关卡选择
                  </button>
                  <button type="button" className="btn ghost" onClick={() => setScreen('menu')}>
                    返回主菜单
                  </button>
                </div>
                <div className="pause-tips">
                  <b>操作提示</b>
                  <span><kbd>E</kbd> 抓取 / 放到托盘 / 拉杆 / 开关</span>
                  <span><kbd>Q</kbd> 把手里的物体归还</span>
                  <span><kbd>Tab</kbd> 打开实验记录本</span>
                  <span><kbd>1</kbd>–<kbd>4</kbd> 辅助模式下切换站点</span>
                </div>
              </div>
              <div className="pause-col">
                <h3>即时设置</h3>
                <SettingsControls settings={settings} onChange={updateSettings} />
              </div>
            </div>
          </div>
        </div>
      )}

      {view && hintOpen && (
        <div className="modal-backdrop">
          <div className="hint-card">
            <div className="eyebrow">HINT {view.hintIndex} / {view.level.hintsTotal}</div>
            <h2>实验提示</h2>
            <p className="hint-text">{view.hintText}</p>
            <p className="panel-note">本次提示已计入得分扣减（当前提示累计扣除 {view.hintPenalty} 分）。</p>
            <button type="button" className="btn accent" onClick={() => { setHintOpen(false); blurActive(); }}>
              我明白了，继续实验
            </button>
          </div>
        </div>
      )}

      {view && notebookOpen && (
        <div className="modal-backdrop">
          <NotebookPanel view={view} onClose={() => { setNotebookOpen(false); blurActive(); }} />
        </div>
      )}

      {view && weighOpen && (
        <div className="modal-backdrop">
          <WeighPanel
            view={view}
            onAction={dispatchAction}
            onClose={() => { setWeighOpen(false); blurActive(); }}
            onReset={handleReset}
          />
        </div>
      )}

      {view && sandboxOpen && sandbox && (
        <div className="modal-backdrop">
          <SandboxPanel
            view={view}
            designs={designs}
            onAction={dispatchAction}
            getCode={() => encodeChallenge(actionsLogRef.current)}
            onSave={(name) => {
              const code = encodeChallenge(actionsLogRef.current);
              const d = saveDesign(name, code);
              return `已保存方案「${d.name}」。`;
            }}
            onLoadCode={loadSandboxCode}
            onDelete={deleteDesign}
            onReset={handleReset}
            onClose={() => { setSandboxOpen(false); blurActive(); }}
          />
        </div>
      )}

      {view && victory && (
        <div className="modal-backdrop victory-backdrop">
          <div className="victory-card">
            <div className="confetti c1" />
            <div className="confetti c2" />
            <div className="confetti c3" />
            <div className="eyebrow">LEVEL CLEAR · {victory.levelId}</div>
            <h1>天平平衡了！</h1>
            <p className="victory-title">{victory.title}</p>
            <div className="victory-stars">
              <Stars count={victory.stars} />
            </div>
            {victory.isNewBest && <div className="new-best">新纪录！已刷新本地最佳成绩</div>}
            <div className="victory-stats">
              <div>
                <small>得分</small>
                <b>{victory.score}</b>
              </div>
              <div>
                <small>步数 / 目标</small>
                <b>{victory.moves} / {victory.par}</b>
              </div>
              <div>
                <small>用时</small>
                <b>{formatTime(victory.timeMs)}</b>
              </div>
            </div>
            {Object.keys(victory.revealed).length > 0 && (
              <div className="victory-reveal">
                变量显影：{Object.entries(victory.revealed).map(([k, v]) => `${k} = ${v}`).join(' · ')}
              </div>
            )}
            {victory.isLast && <p className="final-note">首批 16 关已全部通关！去沙盒实验室继续自由实验吧。</p>}
            <div className="victory-actions">
              {victory.nextLevelId && (
                <button type="button" className="btn accent big" onClick={() => startLevel(victory.nextLevelId!)}>
                  下一关 →
                </button>
              )}
              <button type="button" className="btn" onClick={handleReset}>
                再试一次
              </button>
              <button type="button" className="btn ghost" onClick={() => setScreen('levels')}>
                关卡选择
              </button>
              <button type="button" className="btn ghost" onClick={() => setScreen('menu')}>
                主菜单
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Joystick({ onMove }: { onMove: (x: number, y: number) => void }) {
  const baseRef = useRef<HTMLDivElement>(null);
  const activeId = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });

  const updateFromEvent = (e: ReactPointerEvent<HTMLDivElement>) => {
    const rect = baseRef.current?.getBoundingClientRect();
    if (!rect) return;
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const radius = rect.width / 2 - 12;
    let dx = e.clientX - cx;
    let dy = e.clientY - cy;
    const len = Math.hypot(dx, dy);
    if (len > radius) {
      dx = (dx / len) * radius;
      dy = (dy / len) * radius;
    }
    const nx = dx / radius;
    const ny = dy / radius;
    setKnob({ x: nx, y: ny });
    onMove(nx, ny);
  };

  const end = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (activeId.current !== e.pointerId) return;
    activeId.current = null;
    setKnob({ x: 0, y: 0 });
    onMove(0, 0);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  return (
    <div
      ref={baseRef}
      className="joystick"
      aria-label="虚拟摇杆"
      onPointerDown={(e) => {
        e.preventDefault();
        activeId.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        updateFromEvent(e);
      }}
      onPointerMove={(e) => {
        if (activeId.current === e.pointerId) updateFromEvent(e);
      }}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <div className="joystick-knob" style={{ transform: `translate(${knob.x * 38}px, ${knob.y * 38}px)` }} />
    </div>
  );
}

function NotebookPanel({ view, onClose }: { view: EngineView; onClose: () => void }) {
  return (
    <div className="notebook-card">
      <div className="notebook-head">
        <div>
          <div className="eyebrow">LAB NOTEBOOK</div>
          <h2>实验记录本</h2>
        </div>
        <button type="button" className="btn ghost" onClick={onClose}>
          关闭 (Tab)
        </button>
      </div>
      <div className="notebook-grid">
        <section>
          <h3>当前天平</h3>
          <div className="note-balance">
            <div>
              <b>左盘</b>
              <span>{fmtNum(view.balance.leftMass)} kg × {view.balance.leftArm.toFixed(1)} m = <strong>{fmtNum(view.balance.leftTorque)}</strong></span>
              <small>{view.balance.leftItems.join('、') || '空'}</small>
            </div>
            <div className="note-eq">{view.balance.balanced ? '=' : view.balance.diff > 0 ? '>' : '<'}</div>
            <div>
              <b>右盘</b>
              <span>{fmtNum(view.balance.rightMass)} kg × {view.balance.rightArm.toFixed(1)} m = <strong>{fmtNum(view.balance.rightTorque)}</strong></span>
              <small>{view.balance.rightItems.join('、') || '空'}</small>
            </div>
          </div>
          {Object.keys(view.state.revealed).length > 0 && (
            <p className="note-reveal">
              已显影变量：{Object.entries(view.state.revealed).map(([k, v]) => `${k} = ${v}`).join('，')}
            </p>
          )}
          <p className="panel-note">目标：{view.level.objective}</p>
        </section>
        <section>
          <h3>运算台与机关</h3>
          <ul className="note-list">
            <li>运算模式：<b>{view.state.consoleModeLabel}</b></li>
            <li>中央运算块：<b>{view.state.consoleOpLabel ?? '空'}</b></li>
            {view.state.gates.map((g) => (
              <li key={g.id}>
                {g.gateType.toUpperCase()} 门：A = {g.a ? 1 : 0}
                {g.gateType === 'and' ? `，B = ${g.b ? 1 : 0}` : ''} → {g.active ? `输出 +${g.bonus} kg` : '输出 0 kg'}
              </li>
            ))}
            {view.state.program && (
              <li>程序：{view.state.program.text}（当前重复 {view.state.program.repeat} 次）</li>
            )}
            {view.state.weigh && (
              <li>分治称量：已使用 {view.state.weigh.used} / 2 次</li>
            )}
            <li>步数：{view.state.moves}（目标 {view.level.par}） · 当前得分 {view.score}</li>
          </ul>
        </section>
      </div>
      <section className="notebook-log">
        <h3>实验日志（最近 14 条）</h3>
        <ol>
          {view.state.log.slice(-14).map((line, i) => (
            <li key={`${i}-${line}`}>{line}</li>
          ))}
        </ol>
      </section>
    </div>
  );
}

function WeighPanel({
  view,
  onAction,
  onClose,
  onReset,
}: {
  view: EngineView;
  onAction: (a: GameAction) => void;
  onClose: () => void;
  onReset: () => void;
}) {
  const blocks = view.state.items
    .filter((it) => it.kind === 'weigh_block')
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  const weigh = view.state.weigh;
  const [left, setLeft] = useState<number[]>(() => weigh?.left ?? []);
  const [right, setRight] = useState<number[]>(() => weigh?.right ?? []);

  const cycle = (index: number) => {
    if (left.includes(index)) {
      setLeft(left.filter((i) => i !== index));
      setRight([...right, index]);
    } else if (right.includes(index)) {
      setRight(right.filter((i) => i !== index));
    } else {
      setLeft([...left, index]);
    }
  };

  const used = weigh?.used ?? 0;
  const resultText =
    weigh?.lastResult === 'left'
      ? '左侧更重'
      : weigh?.lastResult === 'right'
        ? '右侧更重'
        : weigh?.lastResult === 'equal'
          ? '平衡'
          : '还没有称量记录';

  return (
    <div className="weigh-card">
      <div className="notebook-head">
        <div>
          <div className="eyebrow">DIVIDE &amp; CONQUER · WEIGHING LOG</div>
          <h2>分治称量面板</h2>
        </div>
        <button type="button" className="btn ghost" onClick={onClose}>
          关闭 (Esc)
        </button>
      </div>
      <p className="panel-note">
        8 个变量块 A–H 中恰有 1 个偏重。点击方块循环切换：不上秤 → 左侧 → 右侧 → 不上秤。最多称量 2 次，然后提交你的答案。
      </p>
      <div className="weigh-blocks">
        {blocks.map((b) => {
          const idx = b.index ?? 0;
          const state = left.includes(idx) ? 'left' : right.includes(idx) ? 'right' : '';
          return (
            <button
              key={b.id}
              type="button"
              className={`weigh-block ${state}`}
              onClick={() => cycle(idx)}
              disabled={used >= 2}
            >
              <b>{b.label}</b>
              <small>{left.includes(idx) ? '左盘' : right.includes(idx) ? '右盘' : '不上秤'}</small>
            </button>
          );
        })}
      </div>
      <div className="weigh-controls">
        <div className="weigh-side-preview">
          <span><b>左</b> {left.length ? left.map((i) => String.fromCharCode(65 + i)).join(' ') : '空'}</span>
          <span><b>右</b> {right.length ? right.map((i) => String.fromCharCode(65 + i)).join(' ') : '空'}</span>
        </div>
        <button
          type="button"
          className="btn accent"
          disabled={used >= 2 || left.length === 0 || right.length === 0}
          onClick={() => onAction({ type: 'weigh', left: [...left].sort((a, b) => a - b), right: [...right].sort((a, b) => a - b) })}
        >
          执行第 {used + 1} 次称量（剩余 {Math.max(0, 2 - used)} 次）
        </button>
      </div>
      <div className={`weigh-result ${weigh?.lastResult ?? 'none'}`}>
        <span>称量结果</span>
        <strong>{resultText}</strong>
        <small>已用 {used} / 2 次</small>
      </div>
      <div className="weigh-answer">
        <h3>提交答案</h3>
        <div className="answer-blocks">
          {blocks.map((b) => {
            const idx = b.index ?? 0;
            const guessed = weigh?.guess === idx;
            return (
              <button key={b.id} type="button" className={`answer-btn ${guessed ? 'guessed' : ''}`} onClick={() => onAction({ type: 'guess', index: idx })}>
                {b.label}
              </button>
            );
          })}
        </div>
        <p className="panel-note">提交错误答案会消耗 1 步，但不会结束本关；超过 2 次称量后只能提交或重置。答对后变量显影。</p>
      </div>
      <div className="weigh-footer">
        <button type="button" className="btn" onClick={onReset}>
          重置关卡（重新获得 2 次称量）
        </button>
        <span>目标 3 步：两次称量 + 提交答案</span>
      </div>
    </div>
  );
}

function SandboxPanel({
  view,
  designs,
  onAction,
  getCode,
  onSave,
  onLoadCode,
  onDelete,
  onReset,
  onClose,
}: {
  view: EngineView;
  designs: SandboxDesign[];
  onAction: (a: GameAction) => void;
  getCode: () => string;
  onSave: (name: string) => string;
  onLoadCode: (code: string) => string;
  onDelete: (id: string) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [codeBox, setCodeBox] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const repeat = view.state.repeat ?? view.state.program?.repeat ?? 3;

  return (
    <div className="sandbox-card">
      <div className="notebook-head">
        <div>
          <div className="eyebrow">SANDBOX WORKBENCH</div>
          <h2>沙盒面板</h2>
        </div>
        <button type="button" className="btn ghost" onClick={onClose}>
          关闭 (B / Esc)
        </button>
      </div>
      <div className="sandbox-grid">
        <section>
          <h3>重复程序</h3>
          <div className="repeat-row">
            <button type="button" className="btn small" onClick={() => onAction({ type: 'set_repeat', repeat: Math.max(0, repeat - 1) })}>
              −
            </button>
            <div className="repeat-value">
              <small>重复次数</small>
              <b>{repeat}</b>
            </div>
            <button type="button" className="btn small" onClick={() => onAction({ type: 'set_repeat', repeat: Math.min(12, repeat + 1) })}>
              +
            </button>
          </div>
          <button type="button" className="btn accent full" onClick={() => onAction({ type: 'run_program' })}>
            运行程序：重复 {repeat} 次，若左重则右盘 +1 kg
          </button>
          <p className="panel-note">
            场景里也有橙色 RUN 拉杆。你可以把 1/2/4/5 kg 砝码、两个 x 变量、AND/NOT 门和 −1、÷2 运算块任意抓上天平；门输入在运算台或用下方按钮切换。
          </p>
          <div className="sandbox-gate-buttons">
            {view.state.gates.map((g) => (
              <div key={g.id} className="gate-toggle-row">
                <span>{g.gateType.toUpperCase()} 门</span>
                <button type="button" className={`btn small ${g.a ? 'on' : ''}`} onClick={() => onAction({ type: 'toggle_gate', gate: g.id, input: 'a' })}>
                  A = {g.a ? 1 : 0}
                </button>
                {g.gateType === 'and' && (
                  <button type="button" className={`btn small ${g.b ? 'on' : ''}`} onClick={() => onAction({ type: 'toggle_gate', gate: g.id, input: 'b' })}>
                    B = {g.b ? 1 : 0}
                  </button>
                )}
                <small>{g.active ? `输出 +${g.bonus} kg` : '输出 0 kg'}</small>
              </div>
            ))}
          </div>
          <div className="sandbox-buttons">
            <button
              type="button"
              className="btn"
              onClick={() => {
                onReset();
                setMsg('沙盒已重置为初始物品。');
              }}
            >
              重置沙盒
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setCodeBox(getCode());
                setMsg('已生成当前方案的挑战码，可复制保存。');
              }}
            >
              导出当前挑战码
            </button>
          </div>
        </section>

        <section>
          <h3>保存与载入本地方案</h3>
          <div className="save-design-row">
            <input
              type="text"
              maxLength={40}
              placeholder="方案名称（例如：7kg 平衡）"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <button
              type="button"
              className="btn accent"
              onClick={() => {
                const feedback = onSave(name);
                setMsg(feedback);
                setName('');
              }}
            >
              保存当前方案
            </button>
          </div>
          {designs.length === 0 ? (
            <p className="panel-note">还没有保存的方案。搭好一个状态后保存，会连同你的抓取/放置/运算动作一起记录。</p>
          ) : (
            <ul className="design-list">
              {designs.map((d) => (
                <li key={d.id}>
                  <div>
                    <b>{d.name}</b>
                    <small>{new Date(d.updatedAt).toLocaleString('zh-CN')}</small>
                  </div>
                  <div className="design-actions">
                    <button type="button" className="btn small" onClick={() => setMsg(onLoadCode(d.code))}>
                      载入
                    </button>
                    <button type="button" className="btn small danger" onClick={() => onDelete(d.id)}>
                      删除
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="code-section">
        <h3>挑战码导入 / 导出</h3>
        <textarea
          value={codeBox}
          onChange={(e) => setCodeBox(e.target.value)}
          placeholder="以 VB1- 开头的挑战码会显示在这里；也可以粘贴别人的挑战码后点击导入。"
          spellCheck={false}
          rows={3}
        />
        <div className="sandbox-buttons">
          <button
            type="button"
            className="btn accent"
            onClick={() => setMsg(onLoadCode(codeBox))}
            disabled={!codeBox.trim()}
          >
            导入挑战码
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              const code = codeBox || getCode();
              setCodeBox(code);
              if (navigator.clipboard?.writeText) {
                navigator.clipboard.writeText(code).then(
                  () => setMsg('挑战码已复制到剪贴板。'),
                  () => setMsg('复制失败，请手动选择文本复制。'),
                );
              } else {
                setMsg('当前环境不支持剪贴板，请手动选择文本复制。');
              }
            }}
          >
            复制挑战码
          </button>
        </div>
        <p className="panel-note">挑战码是当前沙盒动作序列的本地编码（VB1-…），不包含账号或线上发布信息。</p>
      </section>
      {msg && (
        <div className="save-msg sandbox-msg" role="status">
          {msg}
        </div>
      )}
    </div>
  );
}