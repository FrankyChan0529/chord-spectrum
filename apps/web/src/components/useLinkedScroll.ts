import { useEffect, type RefObject } from 'react';
import { useUiStore } from '../store/uiStore';

/**
 * 时间轴与旋律卷帘共享同一个「左边缘 tick」而不是滚动百分比：
 * 两处内容长度不同（小节宽度不同），按百分比换算会让滚动定位块突然跳动；
 * 改为按时间轴刻度换算，两侧看到的时间区间始终一致，拖动时也不会抖动。
 */
export function useLinkedScroll(ref: RefObject<HTMLDivElement | null>, totalTicks: number) {
  const linkedTick = useUiStore((state) => state.linkedTick);
  const setLinkedTick = useUiStore((state) => state.setLinkedTick);
  useEffect(() => {
    const el = ref.current;
    if (!el || totalTicks <= 0) return;
    const max = el.scrollWidth - el.clientWidth;
    if (max <= 0) return;
    const target = Math.max(0, Math.min(max, (linkedTick / totalTicks) * el.scrollWidth));
    // 阈值避免亚像素误差造成的来回微调（定位块抖动）
    if (Math.abs(el.scrollLeft - target) > 2) el.scrollLeft = target;
  }, [linkedTick, totalTicks, ref]);
  return () => {
    const el = ref.current;
    if (!el || totalTicks <= 0 || el.scrollWidth <= 0) return;
    setLinkedTick(Math.round((el.scrollLeft / el.scrollWidth) * totalTicks));
  };
}
