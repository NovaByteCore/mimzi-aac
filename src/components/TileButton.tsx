import { useEffect, useRef, useState } from 'react';
import { allowActivation, insideWithSlack, type TouchPrefs } from '../lib/touch';
import type { Tile } from '../types';
import { TileFace } from './TileFace';
import { useOptionalMimzi } from '../state/MimziStore';
import { displayColor } from '../lib/colors';

interface Props {
  tile: Tile;
  photoUrl?: string;
  onTap: (tile: Tile) => void;
  compact?: boolean;
}

export function TileButton({ tile, photoUrl, onTap, compact }: Props) {
  const [active, setActive] = useState(false);
  const store = useOptionalMimzi();
  const color = displayColor(tile, store?.settings);
  const isFolder = Boolean(tile.linkTo);
  const prefs: TouchPrefs = {
    mode: store?.settings.touchMode ?? 'lift',
    holdMs: store?.settings.touchHoldMs ?? 0,
    repeatMs: store?.settings.touchRepeatMs ?? 0,
  };
  const press = useRef<{ id: number; t: number; fired: boolean } | null>(null);
  const activate = () => {
    if (!allowActivation(prefs)) return;
    setActive(true);
    onTap(tile);
  };
  useEffect(() => {
    if (!active) return;
    const t = setTimeout(() => setActive(false), 450);
    return () => clearTimeout(t);
  }, [active]);

  return (
    <button
      type="button"
      className={`tile tile-${color}${active ? ' tile-active' : ''}${compact ? ' tile-compact' : ''}${photoUrl ? ' tile-has-photo' : ''}${isFolder ? ' tile-folder' : ''}`}
      data-tile-id={tile.id}
      data-arrange-id={tile.id}
      data-word-type={tile.wordType}
      aria-label={isFolder ? `${tile.label} (folder)` : tile.label}
      onPointerDown={(e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          /* not supported */
        }
        press.current = { id: e.pointerId, t: Date.now(), fired: false };
        if (prefs.mode === 'touch') {
          const p = press.current;
          if (prefs.holdMs > 0) {
            window.setTimeout(() => {
              if (press.current === p && !p.fired) {
                p.fired = true;
                activate();
              }
            }, prefs.holdMs);
          } else {
            p.fired = true;
            activate();
          }
        }
      }}
      onPointerUp={(e) => {
        const p = press.current;
        press.current = null;
        if (!p || p.id !== e.pointerId || p.fired) return;
        if (Date.now() - p.t < prefs.holdMs) return; // a brush, not a tap
        if (!insideWithSlack(e.currentTarget.getBoundingClientRect(), e.clientX, e.clientY)) return; // slid off to another picture
        activate();
      }}
      onPointerCancel={() => {
        // Android may cancel a long or slightly moving touch; a touch that already counted stays counted.
        press.current = null;
      }}
      onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => {
        // Keyboard / switch access (no pointer): Enter or Space.
        if (e.detail === 0) activate();
      }}
    >
      <span className="tile-media">
        <TileFace tile={tile} photoUrl={photoUrl} label={tile.label} />
      </span>
      <span className="tile-label">
        {tile.label}
      </span>
    </button>
  );
}
