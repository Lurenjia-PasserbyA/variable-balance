import { useEffect, useState } from 'react';
import { GameScreen } from './components/GameScreen';
import { Leaderboard, LevelSelect, MainMenu, SettingsScreen } from './components/Menus';
import { initEngine } from './game/engine';
import { useAppStore } from './game/store';

export default function App() {
  const screen = useAppStore((s) => s.screen);
  const currentLevelId = useAppStore((s) => s.currentLevelId);
  const [ready, setReady] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    initEngine()
      .then(() => {
        if (alive) setReady(true);
      })
      .catch((err: unknown) => {
        if (alive) setBootError(err instanceof Error ? err.message : 'Rust/WASM 核心加载失败');
      });
    return () => {
      alive = false;
    };
  }, []);

  if (bootError) {
    return (
      <div className="boot-screen">
        <div className="loading-card">
          <h1>实验室无法启动</h1>
          <p>{bootError}</p>
          <p className="panel-note">请刷新页面重试；若仍失败，请确认浏览器支持 WebAssembly。</p>
        </div>
      </div>
    );
  }

  if (!ready) {
    return (
      <div className="boot-screen">
        <div className="loading-card">
          <img className="boot-logo" src={`${import.meta.env.BASE_URL}icon.svg`} alt="" />
          <h1>变量天平 · Variable Balance</h1>
          <p>正在加载 Rust 规则引擎…</p>
          <div className="loading-spinner" />
        </div>
      </div>
    );
  }

  switch (screen) {
    case 'levels':
      return <LevelSelect />;
    case 'leaderboard':
      return <Leaderboard />;
    case 'settings':
      return <SettingsScreen />;
    case 'game':
      return <GameScreen key={`game-${currentLevelId ?? 'L01'}`} levelId={currentLevelId ?? 'L01'} sandbox={false} />;
    case 'sandbox':
      return <GameScreen key="sandbox" levelId="sandbox" sandbox />;
    case 'menu':
    default:
      return <MainMenu />;
  }
}