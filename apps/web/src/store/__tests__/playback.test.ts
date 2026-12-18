import { describe, expect, it } from 'vitest';
import { useProjectStore } from '../projectStore';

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

  it('定位滑块：seekTo 移动共享播放位置并在终点之后清除区间', () => {
    useProjectStore.getState().clearAuditionSelection();
    useProjectStore.getState().seekTo(1920);
    const moved = useProjectStore.getState();
    expect(moved.auditionStartTick).toBe(1920);
    expect(moved.playheadTick).toBe(1920);
    expect(moved.auditionEndTick).toBeNull();
    // 定位点仍在区间内：保留区间终点
    useProjectStore.getState().setAuditionRange(0, 7680);
    useProjectStore.getState().seekTo(3840);
    expect(useProjectStore.getState().auditionStartTick).toBe(3840);
    expect(useProjectStore.getState().auditionEndTick).toBe(7680);
    // 越过终点：退化为「从定位点到结尾」
    useProjectStore.getState().seekTo(11520);
    expect(useProjectStore.getState().auditionEndTick).toBeNull();
    useProjectStore.getState().clearAuditionSelection();
  });
});
