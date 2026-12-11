import { useMemo, useState, type ReactNode } from 'react';
import { useMimzi } from '../state/MimziStore';
import { orderedTiles } from '../lib/grid';
import { TileFace } from '../components/TileFace';
import type { NavTab, Tile } from '../types';

export const NAV_TABS: { id: NavTab; label: string }[] = [
  { id: 'talk', label: 'Talk' },
  { id: 'myday', label: 'My Day' },
  { id: 'favorites', label: 'Favorites' },
  { id: 'people', label: 'My People' },
];

/** The bottom tabs in the grown-up's order (any tab not listed keeps its usual place at the end). */
export function navOrder(order: NavTab[] | undefined): NavTab[] {
  const known = NAV_TABS.map((t) => t.id);
  const listed = (order ?? []).filter((id, i, a) => known.includes(id) && a.indexOf(id) === i);
  return [...listed, ...known.filter((id) => !listed.includes(id))];
}

/** Favorites in the grown-up's order; favorites not yet placed follow in their usual order. */
export function orderFavorites(favs: Tile[], order: string[] | undefined): Tile[] {
  const pos = new Map((order ?? []).map((id, i) => [id, i]));
  return [...favs].sort((a, b) => (pos.get(a.id) ?? 1e6) - (pos.get(b.id) ?? 1e6));
}

function move<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  const [x] = next.splice(from, 1);
  next.splice(to, 0, x);
  return next;
}

/** A list with ▲ / ▼ (and "to the top") on each row — large buttons, easy on a tablet. */
function OrderList<T>({
  items,
  keyOf,
  render,
  onChange,
  testId,
}: {
  items: T[];
  keyOf: (t: T) => string;
  render: (t: T) => ReactNode;
  onChange: (next: T[]) => void;
  testId: string;
}) {
  return (
    <ol className="order-list" data-testid={testId}>
      {items.map((item, i) => (
        <li key={keyOf(item)} data-order-key={keyOf(item)}>
          <span className="order-num">{i + 1}</span>
          <span className="order-item">{render(item)}</span>
          <button type="button" className="btn order-btn" onClick={() => onChange(move(items, i, 0))} disabled={i === 0} aria-label="Move to the top">
            ⤒
          </button>
          <button type="button" className="btn order-btn" onClick={() => onChange(move(items, i, i - 1))} disabled={i === 0} aria-label="Move up">
            ▲
          </button>
          <button type="button" className="btn order-btn" onClick={() => onChange(move(items, i, i + 1))} disabled={i === items.length - 1} aria-label="Move down">
            ▼
          </button>
        </li>
      ))}
    </ol>
  );
}

/**
 * Put things in order: the bottom tabs (and which show), the Favorites words and the My People
 * words. Each change is saved right away and shows on the board.
 */
export function ArrangePanel({ onArrangeBoard }: { onArrangeBoard?: () => void } = {}) {
  const { tiles, settings, updateSettings, saveTileOrders, mediaUrls } = useMimzi();
  const [section, setSection] = useState<'tabs' | 'favorites' | 'people'>('tabs');
  const live = useMemo(() => tiles.filter((t) => !t.deletedAt), [tiles]);
  const favorites = useMemo(() => orderFavorites(live.filter((t) => t.favorite && !t.linkTo), settings.favoriteOrder), [live, settings.favoriteOrder]);
  const people = useMemo(() => orderedTiles(live, 'family'), [live]);
  const hidden = new Set(settings.navHidden ?? []);
  const word = (t: Tile) => (
    <span className="order-word">
      <span className="order-pic">
        <TileFace tile={t} photoUrl={t.photoId ? mediaUrls[t.photoId] : undefined} label={t.label} />
      </span>
      {t.label}
    </span>
  );

  return (
    <section className="panel">
      <h2>Arrange</h2>
      {onArrangeBoard && (
        <div className="arrange-cta">
          <button type="button" className="btn btn-primary big-btn" onClick={onArrangeBoard} data-testid="arrange-on-board">
            Drag to arrange on the board
          </button>
          <p className="muted">Opens Hugo’s board: drag any picture, Quick Word or bottom tab to a new spot. Tap Done when finished.</p>
        </div>
      )}
      <div className="chip-row" role="tablist" aria-label="What to arrange">
        {(
          [
            ['tabs', 'Bottom tabs'],
            ['favorites', 'Favorites'],
            ['people', 'My People'],
          ] as const
        ).map(([id, name]) => (
          <button key={id} type="button" role="tab" aria-selected={section === id} className={`chip-btn${section === id ? ' chip-btn-on' : ''}`} onClick={() => setSection(id)}>
            {name}
          </button>
        ))}
      </div>

      {section === 'tabs' && (
        <>
          <p className="muted">The order of the buttons along the bottom. Untick a tab to hide it from Hugo (Talk always shows; Grown-ups always stays last).</p>
          <OrderList
            testId="order-tabs"
            items={navOrder(settings.navOrder)}
            keyOf={(id) => id}
            render={(id) => (
              <label className="check order-check">
                <input
                  type="checkbox"
                  checked={!hidden.has(id)}
                  disabled={id === 'talk'}
                  onChange={(e) => {
                    const next = new Set(hidden);
                    if (e.target.checked) next.delete(id);
                    else next.add(id);
                    void updateSettings({ navHidden: [...next] });
                  }}
                  aria-label={`Show ${NAV_TABS.find((t) => t.id === id)?.label}`}
                />
                {NAV_TABS.find((t) => t.id === id)?.label}
              </label>
            )}
            onChange={(next) => void updateSettings({ navOrder: next })}
          />
        </>
      )}

      {section === 'favorites' && (
        <>
          <p className="muted">The order the Favorites show in. Add or remove favorites with “Edit favorites” on the Favorites page.</p>
          {favorites.length ? (
            <OrderList testId="order-favorites" items={favorites} keyOf={(t) => t.id} render={word} onChange={(next) => void updateSettings({ favoriteOrder: next.map((t) => t.id) })} />
          ) : (
            <p>No favorites yet.</p>
          )}
        </>
      )}

      {section === 'people' && (
        <>
          <p className="muted">The order of the people on My People. Add, rename or change photos with “Edit people” on My People.</p>
          {people.length ? (
            <OrderList
              testId="order-people"
              items={people}
              keyOf={(t) => t.id}
              render={word}
              onChange={(next) => void saveTileOrders(next.map((t, i) => ({ id: t.id, order: i })))}
            />
          ) : (
            <p>No people yet.</p>
          )}
        </>
      )}
    </section>
  );
}
