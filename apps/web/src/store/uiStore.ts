/**
 * 界面布局状态（不持久化）：宿主式工作台的侧栏/抽屉/停靠页签。
 */
import { create } from 'zustand';

export type LeftPlugin = 'recognize' | 'library' | 'recommend' | 'mix';
export type DockTab = 'curve' | 'melody';
export type RightDrawerTab = 'inspector' | 'export';

interface UiState {
  leftCollapsed: boolean;
  leftPlugin: LeftPlugin;
  rightCollapsed: boolean;
  rightTab: RightDrawerTab;
  dockTab: DockTab;
  dockCollapsed: boolean;
  /** 时间轴与旋律卷帘共享的横向滚动比例（0–1），滚动任一处另一处跟随。 */
  linkedScroll: number;
  setLeftPlugin: (plugin: LeftPlugin) => void;
  toggleLeft: () => void;
  setRightTab: (tab: RightDrawerTab) => void;
  toggleRight: () => void;
  setDockTab: (tab: DockTab) => void;
  toggleDock: () => void;
  setLinkedScroll: (ratio: number) => void;
}

export const useUiStore = create<UiState>((set) => ({
  leftCollapsed: false,
  leftPlugin: 'recognize',
  rightCollapsed: false,
  rightTab: 'inspector',
  dockTab: 'melody',
  dockCollapsed: false,
  linkedScroll: 0,
  setLeftPlugin: (leftPlugin) => set({ leftPlugin, leftCollapsed: false }),
  toggleLeft: () => set((state) => ({ leftCollapsed: !state.leftCollapsed })),
  setRightTab: (rightTab) => set({ rightTab, rightCollapsed: false }),
  toggleRight: () => set((state) => ({ rightCollapsed: !state.rightCollapsed })),
  setDockTab: (dockTab) => set({ dockTab, dockCollapsed: false }),
  toggleDock: () => set((state) => ({ dockCollapsed: !state.dockCollapsed })),
  setLinkedScroll: (ratio) =>
    set((state) => {
      const next = Math.max(0, Math.min(1, ratio));
      return next === state.linkedScroll ? state : { linkedScroll: next };
    }),
}));
