import { useEffect } from 'react';

type RefObject<T> = { current: T };

export type ArrangeGroup = 'board' | 'quick' | 'nav';

/** Which group a draggable element belongs to: pictures on the board, Quick Words, or bottom tabs. */
export function groupOf(el: Element): ArrangeGroup | null {
  const explicit = (el as HTMLElement).dataset?.arrangeGroup as ArrangeGroup | undefined;
  if (explicit) return explicit;
  if (el.closest('.quick-bar')) return 'quick';
  if (el.closest('.board-grid')) return 'board';
  return null;
}

/** Move `id` to where `targetId` is (the others shift along). */
export function moveTo<T>(list: T[], id: T, targetId: T): T[] {
  const from = list.indexOf(id);
  const to = list.indexOf(targetId);
  if (from < 0 || to < 0 || from === to) return list;
  const next = [...list];
  next.splice(from, 1);
  next.splice(to, 0, id);
  return next;
}

const DRAG_START_PX = 8;

/**
 * Arrange mode on the real board: press anything marked with data-arrange-id and drag it onto
 * another item of the same kind to move it there. A press without moving is a normal tap
 * (so tabs and folders still open while arranging).
 */
export function useDragArrange(root: RefObject<HTMLElement | null>, enabled: boolean, onDrop: (group: ArrangeGroup, id: string, targetId: string) => void) {
  useEffect(() => {
    const el = root.current;
    if (!el || !enabled) return;
    let drag: { item: HTMLElement; group: ArrangeGroup; id: string; x: number; y: number; pointerId: number; moving: boolean; target: HTMLElement | null } | null = null;

    const clearTarget = () => {
      drag?.target?.classList.remove('arrange-target');
      if (drag) drag.target = null;
    };
    const end = () => {
      if (!drag) return;
      drag.item.style.transform = '';
      drag.item.style.zIndex = '';
      drag.item.style.pointerEvents = '';
      drag.item.classList.remove('arrange-dragging');
      clearTarget();
      drag = null;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
    };
    const move = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.pointerId) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!drag.moving) {
        if (Math.hypot(dx, dy) < DRAG_START_PX) return;
        drag.moving = true;
        drag.item.classList.add('arrange-dragging');
        drag.item.style.zIndex = '50';
        drag.item.style.pointerEvents = 'none';
      }
      drag.item.style.transform = `translate(${dx}px, ${dy}px) scale(1.06)`;
      const under = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-arrange-id]') ?? null;
      const ok = under && under !== drag.item && groupOf(under) === drag.group ? under : null;
      if (ok !== drag.target) {
        clearTarget();
        if (ok) {
          ok.classList.add('arrange-target');
          drag.target = ok;
        }
      }
    };
    const up = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.pointerId) return;
      const { moving, target, group, id } = drag;
      end();
      if (!moving) return; // a plain tap
      // Swallow the click that follows a drag.
      const stop = (ev: Event) => {
        ev.stopPropagation();
        ev.preventDefault();
      };
      window.addEventListener('click', stop, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 400);
      const targetId = target?.dataset.arrangeId;
      if (targetId && targetId !== id) onDrop(group, id, targetId);
    };
    const cancel = () => end();
    const down = (e: PointerEvent) => {
      if (drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
      const item = (e.target as Element | null)?.closest<HTMLElement>('[data-arrange-id]');
      if (!item || !el.contains(item)) return;
      const group = groupOf(item);
      if (!group) return;
      drag = { item, group, id: item.dataset.arrangeId!, x: e.clientX, y: e.clientY, pointerId: e.pointerId, moving: false, target: null };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', cancel);
    };
    el.addEventListener('pointerdown', down, true);
    return () => {
      el.removeEventListener('pointerdown', down, true);
      end();
    };
  }, [root, enabled, onDrop]);
}
