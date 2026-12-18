import init, { Game, all_levels_json } from '../wasm/pkg/vb_wasm.js';
import type { EngineView, GameAction, LevelSummary } from '../types';

let loading: Promise<void> | null = null;

export async function initEngine(): Promise<void> {
  if (!loading) {
    loading = init().then(() => undefined);
  }
  return loading;
}

export function listLevels(): LevelSummary[] {
  return JSON.parse(all_levels_json()) as LevelSummary[];
}

/** Thin JSON bridge over the Rust/WASM engine; no game rules live in TypeScript. */
export class GameSession {
  private wasm: Game;

  constructor(levelId: string) {
    this.wasm = new Game(levelId);
  }

  view(): EngineView {
    return JSON.parse(this.wasm.view_json()) as EngineView;
  }

  action(action: GameAction): EngineView {
    return JSON.parse(this.wasm.action_json(JSON.stringify(action))) as EngineView;
  }

  hint(): EngineView {
    return JSON.parse(this.wasm.use_hint_json()) as EngineView;
  }

  reset(): EngineView {
    return JSON.parse(this.wasm.reset_json()) as EngineView;
  }

  undo(): EngineView {
    return JSON.parse(this.wasm.undo_json()) as EngineView;
  }

  redo(): EngineView {
    return JSON.parse(this.wasm.redo_json()) as EngineView;
  }

  dispose(): void {
    this.wasm.free();
  }
}