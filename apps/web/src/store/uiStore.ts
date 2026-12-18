/**
 * 界面布局状态（不持久化）：宿主式工作台的侧栏/抽屉/停靠页签。
 */
import { create } from 'zustand';

export type LeftPlugin = 'recognize' | 'library' | 'recommend' | 'mix';
export type DockTab = 'curve' | 'melody';
export type RightDrawerTab = 'inspector' | 'export';
export type RecommendTab = 'single' | 'plans';

interface UiState {
  leftCollapsed: boolean;
  leftPlugin: LeftPlugin;
  rightCollapsed: boolean;
  rightTab: RightDrawerTab;
  dockTab: DockTab;
  dockCollapsed: boolean;
  /** 推荐面板当前页签：单步推荐页选中小节即自动推荐。 */
  recommendTab: RecommendTab;
  /** 时间轴与旋律卷帘共享的横向滚动位置（左边缘 tick），按时间刻度而非百分比同步。 */
  linkedTick: number;
  setLeftPlugin: (plugin: LeftPlugin) => void;
  toggleLeft: () => void;
  setRightTab: (tab: RightDrawerTab) => void;
  toggleRight: () => void;
  setDockTab: (tab: DockTab) => void;
  toggleDock: () => void;
  setRecommendTab: (tab: RecommendTab) => void;
  setLinkedTick: (tick: number) => void;
}

export const useUiStore = create<UiState>((set) => ({
  leftCollapsed: false,
  leftPlugin: 'recognize',
  rightCollapsed: false,
  rightTab: 'inspector',
  dockTab: 'melody',
  dockCollapsed: false,
  recommendTab: 'single',
  linkedTick: 0,
  setLeftPlugin: (leftPlugin) => set({ leftPlugin, leftCollapsed: false }),
  toggleLeft: () => set((state) => ({ leftCollapsed: !state.leftCollapsed })),
  setRightTab: (rightTab) => set({ rightTab, rightCollapsed: false }),
  toggleRight: () => set((state) => ({ rightCollapsed: !state.rightCollapsed })),
  setDockTab: (dockTab) => set({ dockTab, dockCollapsed: false }),
  toggleDock: () => set((state) => ({ dockCollapsed: !state.dockCollapsed })),
  setRecommendTab: (recommendTab) => set({ recommendTab }),
  setLinkedTick: (tick) =>
    set((state) => {
      const next = Math.max(0, Math.round(tick));
      return next === state.linkedTick ? state : { linkedTick: next };
    }),
}));
