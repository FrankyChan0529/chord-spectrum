import { describe, expect, it } from 'vitest';
import { useProjectStore } from '../projectStore';
import { useUiStore } from '../uiStore';

describe('播放选择状态', () => {
  it('playRange 同步进入播放状态，stop 回到选择起点', () => {
    useProjectStore.getState().setAuditionRange(960, 1920);
    useProjectStore.getState().playRange(960, 1920);
    const playing = useProjectStore.getState();
    expect(playing.playing).toBe(true);
    expect(playing.playheadTick).toBe(960);
    useProjectStore.getState().stop();
    const stopped = useProjectStore.getState();
    expect(stopped.playing).toBe(false);
    expect(stopped.playheadTick).toBe(960);
    useProjectStore.getState().clearAuditionSelection();
  });

  it('推荐结果在项目修改后标记为过期', () => {
    useProjectStore.getState().runOpeningRecommendations();
    expect(useProjectStore.getState().recommendations.length).toBeGreaterThan(0);
    expect(useProjectStore.getState().recommendStale).toBe(false);
    useProjectStore.getState().setName('修改后');
    expect(useProjectStore.getState().recommendStale).toBe(true);
    useProjectStore.setState({ recommendations: [], recommendStale: false });
  });

  it('主播放跟随选择；清除选择后回到整句', () => {
    useProjectStore.getState().setAuditionRange(0, 1920);
    useProjectStore.getState().play();
    expect(useProjectStore.getState().playing).toBe(true);
    expect(useProjectStore.getState().playheadTick).toBe(0);
    useProjectStore.getState().stop();
    useProjectStore.getState().clearAuditionSelection();
    const state = useProjectStore.getState();
    expect(state.auditionStartTick).toBe(0);
    expect(state.auditionEndTick).toBeNull();
    expect(state.playheadTick).toBe(0);
  });

  it('和弦块「从头试听到此处」同步选区并立即进入播放', () => {
    useProjectStore.getState().clearAuditionSelection();
    useProjectStore.getState().playFromStartTo(3840);
    const state = useProjectStore.getState();
    expect(state.auditionStartTick).toBe(0);
    expect(state.auditionEndTick).toBe(3840);
    expect(state.playing).toBe(true);
    expect(state.playheadTick).toBe(0);
    useProjectStore.getState().stop();
    expect(useProjectStore.getState().playheadTick).toBe(0);
    useProjectStore.getState().clearAuditionSelection();
  });

  it('选中已有和弦块时同步和弦库根音与品质', () => {
    const block = useProjectStore.getState().project.blocks[0]!;
    useProjectStore.getState().selectBlock(block.id);
    const state = useProjectStore.getState();
    expect(state.libraryQuality).toBe(block.chord.quality);
    expect(state.selectedBlockId).toBe(block.id);
    useProjectStore.getState().setLibraryQuality('maj7');
  });

  it('推荐槽位跟随选中小节，并自动识别首和弦/续接', () => {
    useProjectStore.getState().loadStarterProject();
    useProjectStore.getState().setActiveSlot(0);
    expect(useProjectStore.getState().recommendSlotStart).toBe(0);
    expect(useProjectStore.getState().recommendAutoMode).toBe('opening');
    useProjectStore.getState().setActiveSlot(3840);
    expect(useProjectStore.getState().recommendSlotStart).toBe(3840);
    expect(useProjectStore.getState().recommendAutoMode).toBe('next');
    // 空小节（示例项目第 5 小节）前面已有和弦 → 续接
    useProjectStore.getState().setActiveSlot(15360);
    expect(useProjectStore.getState().recommendAutoMode).toBe('next');
    // 自动算法：第 1 小节走首和弦，第 2 小节走续接
    useProjectStore.getState().setActiveSlot(0);
    useProjectStore.getState().runSlotRecommendations();
    expect(useProjectStore.getState().recMode).toBe('opening');
    useProjectStore.getState().setActiveSlot(3840);
    useProjectStore.getState().runSlotRecommendations();
    expect(useProjectStore.getState().recMode).toBe('next');
    expect(useProjectStore.getState().recommendSlotStart).toBe(3840);
  });

  it('非首和弦可切换单边/前后都看两种上下文算法', () => {
    useProjectStore.getState().setActiveSlot(3840);
    useProjectStore.getState().setRecommendContext('bothSides');
    useProjectStore.getState().runNextRecommendations();
    expect(useProjectStore.getState().recommendContext).toBe('bothSides');
    expect(useProjectStore.getState().recommendations[0]?.breakdown.wNext).toBeGreaterThan(0);
    useProjectStore.getState().setRecommendContext('prevOnly');
    useProjectStore.getState().runNextRecommendations();
    expect(useProjectStore.getState().recommendations[0]?.breakdown.wNext).toBe(0);
  });

  it('关键小节与首和弦等价：前面的和弦不并入该乐句，单步推荐改走首和弦', () => {
    const store = useProjectStore.getState();
    store.loadStarterProject();
    store.setActiveSlot(3840);
    expect(useProjectStore.getState().recommendAutoMode).toBe('next');

    useProjectStore.getState().toggleKeyBar();
    expect(useProjectStore.getState().project.phraseKeyBars).toEqual([1]);

    useProjectStore.getState().setActiveSlot(3840);
    expect(useProjectStore.getState().recommendAutoMode).toBe('opening');
    useProjectStore.getState().runSlotRecommendations();
    const result = useProjectStore.getState();
    expect(result.recMode).toBe('opening');
    expect(result.recommendations[0]?.reasons.some((reason) => reason.includes('开场先验'))).toBe(true);

    // 取消关键小节后恢复为续接算法
    useProjectStore.getState().toggleKeyBar();
    expect(useProjectStore.getState().project.phraseKeyBars).toEqual([]);
    useProjectStore.getState().setActiveSlot(3840);
    expect(useProjectStore.getState().recommendAutoMode).toBe('next');
    useProjectStore.setState({ recommendations: [], recommendStale: false });
  });

  it('单步推荐页选中小节即自动推荐，整句方案页不覆盖候选', () => {
    useUiStore.setState({ leftPlugin: 'recommend', recommendTab: 'single', leftCollapsed: false });
    useProjectStore.getState().loadStarterProject();
    useProjectStore.setState({ recommendations: [], plans: [], recMode: 'none', recommendStale: false });
    useProjectStore.getState().setActiveSlot(3840);
    const state = useProjectStore.getState();
    expect(state.recommendations.length).toBeGreaterThan(0);
    expect(state.recMode).toBe('next');
    expect(state.recommendStale).toBe(false);

    // 整句方案页签下选中小节不自动覆盖候选
    useUiStore.setState({ recommendTab: 'plans' });
    useProjectStore.setState({ recommendations: [], recMode: 'none', recommendStale: false });
    useProjectStore.getState().setActiveSlot(7680);
    expect(useProjectStore.getState().recommendations.length).toBe(0);

    useUiStore.setState({ leftPlugin: 'recognize', recommendTab: 'single' });
  });
});
