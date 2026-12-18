import { useEffect, useRef, type RefObject } from 'react';
import { useUiStore } from '../store/uiStore';

/**
 * 时间轴与旋律卷帘共享同一个「左边缘 tick」而不是滚动百分比：
 * 两处内容长度不同（小节宽度不同），按百分比换算会让滚动定位块突然跳动；
 * 改为按时间轴刻度换算，两侧看到的时间区间始终一致，拖动时也不会抖动。
 */
export function useLinkedScroll(ref: RefObject<HTMLDivElement | null>, totalTicks: number) {
  const linkedTick = useUiStore((state) => state.linkedTick);
  const setLinkedTick = useUiStore((state) => state.setLinkedTick);
  // 记录最近一次「由联动写入」的滚动位置：它触发的 scroll 事件不能再回写 tick，
  // 否则被夹在内容端点的一侧会把另一端拽回去，形成互相拉扯的错误平衡。
  const lastApplied = useRef<number | null>(null);
  const apply = (el: HTMLDivElement, tick: number) => {
    const max = el.scrollWidth - el.clientWidth;
    if (max <= 0) return;
    // 末端用「到结尾」标记，保证两条滚动条能同时拖到各自最右端
    const target = tick >= totalTicks - 1
      ? max
      : Math.max(0, Math.min(max, (tick / totalTicks) * el.scrollWidth));
    if (Math.abs(el.scrollLeft - target) <= 2) return;
    lastApplied.current = target;
    el.scrollLeft = target;
  };
  useEffect(() => {
    const el = ref.current;
    if (!el || totalTicks <= 0) return;
    apply(el, linkedTick);
  }, [linkedTick, totalTicks, ref]);
  // 窗口左右拉伸或侧栏收起/展开导致容器宽度变化时，按同一 tick 重新对齐滚动位置
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => apply(el, useUiStore.getState().linkedTick));
    observer.observe(el);
    return () => observer.disconnect();
  }, [totalTicks, ref]);
  return () => {
    const el = ref.current;
    if (!el || totalTicks <= 0 || el.scrollWidth <= 0) return;
    const applied = lastApplied.current;
    lastApplied.current = null;
    // 联动写入自己触发的 scroll：位置没被用户再改动过，忽略即可
    if (applied !== null && Math.abs(el.scrollLeft - applied) <= 2) return;
    const max = el.scrollWidth - el.clientWidth;
    setLinkedTick(el.scrollLeft >= max - 2 ? totalTicks : Math.round((el.scrollLeft / el.scrollWidth) * totalTicks));
  };
}

/**
 * 播放跟播：播放头离开可视区时把它居中。
 * 用户一旦手动滚动（拖动条子、滚轮、触控板）就暂停跟播 1.6 秒，
 * 否则跟播每一帧都会把滚动位置抢回去，造成条子闪烁与定位错乱。
 */
export function usePlayheadFollow(
  ref: RefObject<HTMLDivElement | null>,
  playheadTick: number,
  totalTicks: number,
  playing: boolean,
) {
  const pauseUntil = useRef(0);
  const lastFollow = useRef<{ value: number; at: number } | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const onScroll = () => {
      const record = lastFollow.current;
      // 刚由跟播写入的位置：忽略，不当作手动滚动
      if (record && performance.now() - record.at <= 160 && Math.abs(el.scrollLeft - record.value) <= 2) return;
      lastFollow.current = null;
      pauseUntil.current = Date.now() + 1600;
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [ref]);
  useEffect(() => {
    if (!playing) return;
    const el = ref.current;
    if (!el || totalTicks <= 0) return;
    if (Date.now() < pauseUntil.current) return;
    const x = (Math.min(playheadTick, totalTicks) / totalTicks) * el.scrollWidth;
    if (x >= el.scrollLeft + 24 && x <= el.scrollLeft + el.clientWidth - 24) return;
    const target = Math.max(0, Math.min(el.scrollWidth - el.clientWidth, x - el.clientWidth / 2));
    if (Math.abs(el.scrollLeft - target) <= 2) return;
    lastFollow.current = { value: target, at: performance.now() };
    el.scrollLeft = target;
  }, [playheadTick, playing, totalTicks, ref]);
}
