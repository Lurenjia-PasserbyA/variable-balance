import { create } from 'zustand';
import type { BestRecord, SaveData, SandboxDesign, Settings } from '../types';
import { isBetterRecord, loadSave, normalizeSave, persistSave } from './save';

export type Screen = 'menu' | 'levels' | 'game' | 'sandbox' | 'leaderboard' | 'settings';

interface AppStore {
  save: SaveData;
  screen: Screen;
  currentLevelId: string | null;
  setScreen: (screen: Screen) => void;
  startLevel: (levelId: string) => void;
  startSandbox: () => void;
  updateSettings: (patch: Partial<Settings>) => void;
  recordResult: (record: BestRecord) => boolean;
  saveDesign: (name: string, code: string) => SandboxDesign;
  deleteDesign: (id: string) => void;
  replaceSave: (save: SaveData) => void;
  resetSave: () => void;
}

const emptySave = (): SaveData => normalizeSave(null);

export const useAppStore = create<AppStore>((set, get) => {
  const persist = (save: SaveData) => {
    persistSave(save);
    set({ save });
  };

  return {
    save: loadSave(),
    screen: 'menu',
    currentLevelId: null,
    setScreen: (screen) => set({ screen }),
    startLevel: (levelId) => set({ screen: 'game', currentLevelId: levelId }),
    startSandbox: () => set({ screen: 'sandbox', currentLevelId: 'sandbox' }),
    updateSettings: (patch) => {
      const save = get().save;
      persist({ ...save, settings: { ...save.settings, ...patch } });
    },
    recordResult: (record) => {
      const save = get().save;
      const prev = save.records[record.levelId];
      if (!isBetterRecord(record, prev)) return false;
      persist({ ...save, records: { ...save.records, [record.levelId]: record } });
      return true;
    },
    saveDesign: (name, code) => {
      const save = get().save;
      const clean = name.trim().slice(0, 40) || '未命名方案';
      const existing = save.designs.find((d) => d.name === clean);
      const now = new Date().toISOString();
      let design: SandboxDesign;
      let designs: SandboxDesign[];
      if (existing) {
        design = { ...existing, code, updatedAt: now };
        designs = save.designs.map((d) => (d.id === existing.id ? design : d));
      } else {
        design = {
          id: typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `design-${Date.now()}`,
          name: clean,
          code,
          updatedAt: now,
        };
        designs = [design, ...save.designs];
      }
      persist({ ...save, designs });
      return design;
    },
    deleteDesign: (id) => {
      const save = get().save;
      persist({ ...save, designs: save.designs.filter((d) => d.id !== id) });
    },
    replaceSave: (save) => persist(normalizeSave(save)),
    resetSave: () => persist(emptySave()),
  };
});