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
});
