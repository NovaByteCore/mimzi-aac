/*
 * Toddler-friendly taps. A browser "click" is lost when the finger slides a little, presses
 * for a while (Android treats it as a long-press), or lands half on the edge — so Mimzi decides
 * itself: a touch that ends inside the picture (with some slack) counts, however long it lasted.
 * Grown-ups can choose when it speaks and filter brushes and fast repeats.
 */
export interface TouchPrefs {
  mode: 'lift' | 'touch';
  holdMs: number;
  repeatMs: number;
}

/** Extra room around a picture where lifting the finger still counts (px). */
export const TOUCH_SLACK_PX = 24;

let lastActivation = 0;

/** Should this tap speak? Applies "ignore fast repeats" across all pictures. */
export function allowActivation(prefs: TouchPrefs, now = Date.now()): boolean {
  if (prefs.repeatMs > 0 && now - lastActivation < prefs.repeatMs) return false;
  lastActivation = now;
  return true;
}

export function insideWithSlack(rect: { left: number; top: number; right: number; bottom: number }, x: number, y: number, slack = TOUCH_SLACK_PX): boolean {
  return x >= rect.left - slack && x <= rect.right + slack && y >= rect.top - slack && y <= rect.bottom + slack;
}

export function resetTouchForTests(): void {
  lastActivation = 0;
}
