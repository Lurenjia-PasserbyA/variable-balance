/* tslint:disable */
/* eslint-disable */
export function all_levels_json(): string;
export function validate_levels_json(): string;
/**
 * Browser-side handle around the Rust rule engine. All mutations happen here,
 * so the TypeScript layer never duplicates game rules.
 */
export class Game {
  free(): void;
  reset_json(): string;
  action_json(action_json: string): string;
  use_hint_json(): string;
  constructor(level_id: string);
  redo_json(): string;
  undo_json(): string;
  view_json(): string;
}

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
  readonly memory: WebAssembly.Memory;
  readonly __wbg_game_free: (a: number, b: number) => void;
  readonly all_levels_json: () => [number, number];
  readonly game_action_json: (a: number, b: number, c: number) => [number, number];
  readonly game_new: (a: number, b: number) => [number, number, number];
  readonly game_redo_json: (a: number) => [number, number];
  readonly game_reset_json: (a: number) => [number, number];
  readonly game_undo_json: (a: number) => [number, number];
  readonly game_use_hint_json: (a: number) => [number, number];
  readonly game_view_json: (a: number) => [number, number];
  readonly validate_levels_json: () => [number, number];
  readonly __wbindgen_export_0: WebAssembly.Table;
  readonly __wbindgen_free: (a: number, b: number, c: number) => void;
  readonly __wbindgen_malloc: (a: number, b: number) => number;
  readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
  readonly __externref_table_dealloc: (a: number) => void;
  readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;
/**
* Instantiates the given `module`, which can either be bytes or
* a precompiled `WebAssembly.Module`.
*
* @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
*
* @returns {InitOutput}
*/
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
* If `module_or_path` is {RequestInfo} or {URL}, makes a request and
* for everything else, calls `WebAssembly.instantiate` directly.
*
* @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
*
* @returns {Promise<InitOutput>}
*/
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
