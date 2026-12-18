import { useEffect, type RefObject } from 'react';
import { useUiStore } from '../store/uiStore';

/**
 * 时间轴与旋律卷帘共享同一个横向滚动比例：
 * 返回值用作滚动容器的 onScroll 回调，滚动时把比例写入 store；
 * 另一处监听比例后把自身滚动条移动到相同比例，实现双向联动。
 */
export function useLinkedScroll(ref: RefObject<HTMLDivElement | null>) {
  const linked = useUiStore((state) => state.linkedScroll);
  const setLinked = useUiStore((state) => state.setLinkedScroll);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const target = max > 0 ? linked * max : 0;
    if (Math.abs(el.scrollLeft - target) > 1) el.scrollLeft = target;
  }, [linked, ref]);
  return () => {
    const el = ref.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    if (max > 0) setLinked(el.scrollLeft / max);
  };
}
