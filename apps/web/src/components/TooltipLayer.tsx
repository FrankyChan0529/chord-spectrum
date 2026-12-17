import { useEffect, useState } from 'react';

interface TipState {
  text: string;
  x: number;
  y: number;
}

/** 将原生 title 统一转为即时显示的悬浮提示；也支持 data-tip 自定义文案。 */
function resolveTarget(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  return target.closest('[data-tip], [title]') as HTMLElement | null;
}

export function TooltipLayer() {
  const [tip, setTip] = useState<TipState | null>(null);

  useEffect(() => {
    let active: HTMLElement | null = null;
    let savedTitle: string | null = null;

    const restore = () => {
      if (active && savedTitle !== null && !active.hasAttribute('title')) active.setAttribute('title', savedTitle);
      active = null;
      savedTitle = null;
    };
    const hide = () => {
      restore();
      setTip(null);
    };
    const clampPosition = (x: number, y: number) => ({
      x: Math.min(x + 14, Math.max(8, window.innerWidth - 280)),
      y: Math.min(y + 18, Math.max(8, window.innerHeight - 64)),
    });
    const showFor = (el: HTMLElement, x: number, y: number) => {
      const title = el.getAttribute('title');
      const text = el.dataset.tip ?? title ?? '';
      if (!text.trim()) return;
      if (el !== active) {
        restore();
        active = el;
        if (title) {
          savedTitle = title;
          el.removeAttribute('title');
        }
      }
      const pos = clampPosition(x, y);
      setTip({ text, x: pos.x, y: pos.y });
    };

    const onPointerOver = (event: PointerEvent) => {
      const el = resolveTarget(event.target);
      if (!el) {
        if (active) hide();
        return;
      }
      if (el !== active) showFor(el, event.clientX, event.clientY);
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!active) return;
      const pos = clampPosition(event.clientX, event.clientY);
      setTip((prev) => (prev ? { ...prev, x: pos.x, y: pos.y } : prev));
    };
    const onPointerOut = (event: PointerEvent) => {
      if (!active) return;
      const next = event.relatedTarget;
      if (next instanceof Node && active.contains(next)) return;
      hide();
    };
    const onFocusIn = (event: FocusEvent) => {
      const el = resolveTarget(event.target);
      if (!el) return;
      const rect = el.getBoundingClientRect();
      showFor(el, rect.left + 8, rect.bottom - 4);
    };

    document.addEventListener('pointerover', onPointerOver);
    document.addEventListener('pointermove', onPointerMove);
    document.addEventListener('pointerout', onPointerOut);
    document.addEventListener('pointerdown', hide);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', hide);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('blur', hide);
    return () => {
      document.removeEventListener('pointerover', onPointerOver);
      document.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerout', onPointerOut);
      document.removeEventListener('pointerdown', hide);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', hide);
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('blur', hide);
    };
  }, []);

  if (!tip) return null;
  return (
    <div className="tooltip-layer" role="tooltip" data-testid="tooltip-layer" style={{ left: tip.x, top: tip.y }}>
      {tip.text}
    </div>
  );
}
