import React, { useEffect, useRef } from 'react';

// Painting boxes on the availability grid.
//  - Mouse: press and drag. The block between where you pressed and where you are gets filled.
//  - Touch: a tap toggles one box, and swiping scrolls the page like normal. Press and hold for a
//    moment, then drag, to fill a block.
// If the first box was already filled, dragging clears boxes instead.

const HOLD_MS = 250; // how long a finger has to stay still before dragging paints
const MOVE_LIMIT = 8; // pixels a finger can wobble and still count as staying still
const EDGE_TOP = 90; // while painting, getting this close to the top of the screen scrolls up
const EDGE_BOTTOM = 130; // same for the bottom, which is taller because of the save bar
const EDGE_SIDE = 24;
const SCROLL_STEP = 8;

interface Cell {
  day: number;
  row: number;
}

interface Drag {
  anchor: Cell;
  filling: boolean;
  before: Set<string>;
}

interface PaintGridOptions {
  selected: Set<string>;
  keyAt: (day: number, row: number) => string;
  onChange: (next: Set<string>) => void;
}

const cellFromElement = (el: Element | null): Cell | null => {
  const cell = el?.closest<HTMLElement>('[data-day]');
  return cell ? { day: Number(cell.dataset.day), row: Number(cell.dataset.row) } : null;
};

export const usePaintGrid = (options: PaintGridOptions) => {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const pointerType = useRef('mouse');
  // The event listeners below are only added once, so they read the newest values from here
  const latest = useRef(options);
  latest.current = options;

  const change = (next: Set<string>) => {
    // Remember it right away, because more drag events can arrive before the next render
    latest.current = { ...latest.current, selected: next };
    latest.current.onChange(next);
  };

  // Fill (or clear) every box between where the drag started and this one
  const paintTo = (cell: Cell) => {
    const current = drag.current;
    if (!current) return;
    const { keyAt, selected } = latest.current;
    const next = new Set(current.before);
    for (let day = Math.min(current.anchor.day, cell.day); day <= Math.max(current.anchor.day, cell.day); day++) {
      for (let row = Math.min(current.anchor.row, cell.row); row <= Math.max(current.anchor.row, cell.row); row++) {
        if (current.filling) next.add(keyAt(day, row));
        else next.delete(keyAt(day, row));
      }
    }
    const unchanged = next.size === selected.size && Array.from(next).every((key) => selected.has(key));
    if (!unchanged) change(next);
  };

  const startDrag = (cell: Cell) => {
    const { selected, keyAt } = latest.current;
    drag.current = { anchor: cell, filling: !selected.has(keyAt(cell.day, cell.row)), before: new Set(selected) };
    paintTo(cell);
  };

  // A mouse button can be let go anywhere on the page
  useEffect(() => {
    const stop = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') drag.current = null;
    };
    window.addEventListener('pointerup', stop);
    return () => window.removeEventListener('pointerup', stop);
  }, []);

  // Touch needs its own listeners: React's touchmove cannot stop the page from scrolling
  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;

    let holdTimer = 0;
    let frame = 0;
    let startX = 0;
    let startY = 0;
    let x = 0;
    let y = 0;
    let painting = false;
    let moved = false;

    const paintUnderFinger = () => {
      const cell = cellFromElement(document.elementFromPoint(x, y));
      if (cell) paintTo(cell);
    };

    // While dragging, scroll when the finger is near an edge, so long blocks can be filled in one go
    const autoScroll = () => {
      if (moved) {
        const scroller = scrollerRef.current;
        let scrolled = false;
        if (y < EDGE_TOP || y > window.innerHeight - EDGE_BOTTOM) {
          window.scrollBy({ top: y < EDGE_TOP ? -SCROLL_STEP : SCROLL_STEP, behavior: 'instant' });
          scrolled = true;
        }
        if (scroller && scroller.scrollWidth > scroller.clientWidth) {
          const box = scroller.getBoundingClientRect();
          if (x > box.right - EDGE_SIDE) {
            scroller.scrollLeft += SCROLL_STEP;
            scrolled = true;
          } else if (x < box.left + 48 + EDGE_SIDE) {
            scroller.scrollLeft -= SCROLL_STEP;
            scrolled = true;
          }
        }
        if (scrolled) paintUnderFinger();
      }
      frame = requestAnimationFrame(autoScroll);
    };

    const end = () => {
      window.clearTimeout(holdTimer);
      cancelAnimationFrame(frame);
      painting = false;
      drag.current = null;
    };

    const onStart = (e: TouchEvent) => {
      end();
      moved = false;
      const cell = cellFromElement(e.target as Element);
      if (!cell || e.touches.length > 1) return;
      startX = x = e.touches[0].clientX;
      startY = y = e.touches[0].clientY;
      holdTimer = window.setTimeout(() => {
        painting = true;
        navigator.vibrate?.(10);
        startDrag(cell);
        frame = requestAnimationFrame(autoScroll);
      }, HOLD_MS);
    };

    const onMove = (e: TouchEvent) => {
      x = e.touches[0].clientX;
      y = e.touches[0].clientY;
      const farEnough = Math.hypot(x - startX, y - startY) > MOVE_LIMIT;
      if (painting) {
        e.preventDefault(); // keep the page still under the finger
        if (farEnough) moved = true;
        paintUnderFinger();
      } else if (farEnough) {
        window.clearTimeout(holdTimer); // they are scrolling
      }
    };

    const onEnd = (e: TouchEvent) => {
      // After a hold, stop the browser from also sending a click, which would toggle the box again
      if (painting && e.cancelable) e.preventDefault();
      end();
    };

    // Holding a finger down would otherwise open the phone's long press menu
    const noMenu = (e: Event) => e.preventDefault();

    grid.addEventListener('touchstart', onStart, { passive: true });
    grid.addEventListener('touchmove', onMove, { passive: false });
    grid.addEventListener('touchend', onEnd, { passive: false });
    grid.addEventListener('touchcancel', end);
    grid.addEventListener('contextmenu', noMenu);
    return () => {
      end();
      grid.removeEventListener('touchstart', onStart);
      grid.removeEventListener('touchmove', onMove);
      grid.removeEventListener('touchend', onEnd);
      grid.removeEventListener('touchcancel', end);
      grid.removeEventListener('contextmenu', noMenu);
    };
  }, []);

  const cellProps = (day: number, row: number) => ({
    'data-day': day,
    'data-row': row,
    onPointerDown: (e: React.PointerEvent) => {
      pointerType.current = e.pointerType;
      if (e.pointerType === 'mouse' && e.button === 0) startDrag({ day, row });
    },
    onPointerEnter: (e: React.PointerEvent) => {
      if (e.pointerType === 'mouse') paintTo({ day, row });
    },
    // Taps and the keyboard use click. A mouse was already handled when the button went down.
    onClick: (e: React.MouseEvent) => {
      if (pointerType.current === 'mouse' && e.detail !== 0) return;
      const { selected, keyAt } = latest.current;
      const key = keyAt(day, row);
      const next = new Set(selected);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      change(next);
    },
  });

  return { scrollerRef, gridRef, cellProps };
};
