import { compactBoardWords } from './lib/manageWords';
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { useMimzi } from './state/MimziStore';
import { FavoritesEditor } from './parent/FavoritesEditor';
import { Board } from './components/Board';
import { getRecentPictures, onRecentPictures, pictureUrls, type RecentPicture } from './lib/recentPictures';
import { everydayPictures } from './lib/pictureSets';
import { SentenceBar, SpokenBar } from './components/SentenceBar';
import { Icon } from './components/Icon';
import { GroupsSheet } from './components/GroupsSheet';
import { TileButton } from './components/TileButton';
import { TileFace } from './components/TileFace';
import { HoldButton } from './components/HoldButton';
import { sentenceReducer, sentenceText } from './lib/sentence';
import { speakText, speakTile, spokenFor, type SpeakOptions } from './lib/speech';
import { HOME_PAGE } from './data/vocabulary';
import { mulberryUrl } from './lib/colors';
import { remoteSymbolUrls } from './lib/symbols';
import { scheduleSymbolUrls } from './lib/myday';
import type { MyDayTool, SpeechState, Tile, Utterance } from './types';
import { ParentGate } from './parent/ParentGate';
import type { ParentStart } from './parent/ParentMode';
import { isPreview, listenForChanges, previewPage } from './lib/preview';
import { navOrder, orderFavorites } from './parent/ArrangePanel';
import type { NavTab } from './types';
import { warmUpNativeTts } from './lib/nativeTts';
import { orderedTiles } from './lib/grid';
import { moveTo, useDragArrange, type ArrangeGroup } from './lib/useDragArrange';
import { ParentMode } from './parent/ParentMode';
import { MyDayView } from './components/MyDayView';
import { ScheduleEditor } from './parent/schedule/ScheduleEditor';
import { QuickScheduleEditor } from './parent/schedule/QuickScheduleEditor';

type View = 'talk' | 'myday' | 'favorites' | 'people' | 'parent';

export function App() {
  const store = useMimzi();
  const { tiles, categories, settings, mediaUrls, grow } = store;
  const wordsToReview = grow.remind && grow.items.some((item) => item.status === 'pending');
  const [view, setView] = useState<View>('talk');
  const [gateOpen, setGateOpen] = useState(false);
  /** Arrange mode (opened from Grown-ups): drag pictures, Quick Words and bottom tabs on the real board. */
  const [arranging, setArranging] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  /** Where Parent Mode opens after the PIN (an "Edit" button opens it right at that page's words). */
  const [parentStart, setParentStart] = useState<ParentStart | undefined>(undefined);
  const editInParent = (start: ParentStart) => {
    setParentStart(start);
    setGateOpen(true);
  };
  const [groupsOpen, setGroupsOpen] = useState(false);
  const [favoritesOpen, setFavoritesOpen] = useState(false);
  const [quickEdit, setQuickEdit] = useState<{ tool: MyDayTool; card?: 'first' | 'then' | number } | null>(null);
  const [scheduleEdit, setScheduleEdit] = useState<MyDayTool | null>(null);
  // Page navigation: a stack of page ids (Home at the bottom) for folders, Back and Home.
  const [stack, setStack] = useState<string[]>(previewPage && previewPage !== HOME_PAGE ? [HOME_PAGE, previewPage] : [HOME_PAGE]);
  // Board preview inside Parent Mode: reload when the grown-up changes something.
  useEffect(() => (isPreview ? listenForChanges(() => location.reload()) : undefined), []);
  // Start the tablet's voice right away so the first tap is heard (Android app only).
  useEffect(() => {
    if (!isPreview) warmUpNativeTts();
  }, []);
  const categoryId = stack[stack.length - 1];
  const setCategoryId = (id: string) => setStack(id === HOME_PAGE ? [HOME_PAGE] : [HOME_PAGE, id]);
  const lastTap = useRef<{ id: string; at: number }>({ id: '', at: 0 });
  /** Per page: the first slot on screen (not a page number), so rotating keeps the same words. */
  const [pages, setPages] = useState<Record<string, number>>({});
  const [sentence, dispatch] = useReducer(sentenceReducer, []);
  // What was last said, exactly as it was said, so "Say it again" and "Try again" replay the
  // same recording, pronunciation and language.
  const [lastSpoken, setLastSpokenRaw] = useState<Utterance | null>(null);
  const [speech, setSpeech] = useState<SpeechState | null>(null);
  const speechSeq = useRef(0);

  const visibleCategories = useMemo(
    () => categories.filter((c) => !c.hidden).sort((a, b) => a.order - b.order),
    [categories],
  );
  useEffect(() => {
    if (categories.length && !categories.some((c) => c.id === categoryId)) setStack([HOME_PAGE]);
  }, [categories, categoryId]);

  const tilesById = useMemo(() => new Map(tiles.map((t) => [t.id, t])), [tiles]);

  // Arrange mode: what a drop means depends on the page being shown (set further down each render).
  const dropRef = useRef<(group: ArrangeGroup, id: string, targetId: string) => void>(() => undefined);
  const onArrangeDrop = useMemo(() => (group: ArrangeGroup, id: string, targetId: string) => dropRef.current(group, id, targetId), []);
  useDragArrange(rootRef, arranging && !isPreview, onArrangeDrop);
  const [recentPics, setRecentPics] = useState<RecentPicture[]>([]);
  useEffect(() => {
    void getRecentPictures().then(setRecentPics);
    return onRecentPictures(setRecentPics);
  }, []);

  // Save every symbol the board uses for offline use (service worker cache).
  useEffect(() => {
    if (!('serviceWorker' in navigator) || store.status !== 'ready') return;
    const t = setTimeout(() => {
      const urls = new Set<string>([
        ...remoteSymbolUrls(tiles, { symbolStyle: settings.symbolStyle }),
        ...scheduleSymbolUrls(store.myDay),
        // Recent and everyday pictures, so the picture picker works offline on the tablet.
        ...pictureUrls([...recentPics, ...everydayPictures()]),
      ]);
      for (const x of [...tiles, ...categories]) {
        if (x.symbol?.startsWith('mul:')) urls.add(mulberryUrl(x.symbol.slice(4)));
        const fb = (x as Tile).fallbackSymbol;
        if (fb?.startsWith('mul:')) urls.add(mulberryUrl(fb.slice(4)));
      }
      void navigator.serviceWorker.ready.then((reg) => reg.active?.postMessage({ type: 'mimzi:cache-symbols', urls: [...urls] }));
    }, 1500);
    return () => clearTimeout(t);
  }, [tiles, categories, store.status, settings.symbolStyle, store.myDay, recentPics]);
  const speechOpts: SpeakOptions = {
    rate: settings.speechRate,
    lang: settings.speechLang,
    voiceURI: settings.voiceURI,
    voiceName: settings.voiceName,
    sharedVoiceName: settings.sharedVoiceName,
    pitch: settings.speechPitch,
    volume: settings.speechVolume,
    interrupt: settings.interruptMode,
  };

  /** Is the phrase visible in the bar at the top of the screen right now? */
  const shownAtTop = (text: string) => {
    if (settings.showSentenceBar) {
      const words = sentenceText(sentence);
      return words === text || sentence.some((i) => i.label === text);
    }
    return lastSpoken?.text === text;
  };

  /** Speak an utterance and report honestly what happened (never "success" if nothing played). */
  const play = (u: Utterance, atTop: boolean) => {
    const seq = ++speechSeq.current;
    setSpeech({ utterance: u, status: 'speaking', atTop });
    const opts = { ...speechOpts, lang: u.lang || speechOpts.lang };
    void (u.audioUrl ? speakTile(u.speak, u.audioUrl, opts) : speakText(u.speak, opts)).then((r) => {
      if (seq !== speechSeq.current) return; // a newer request owns the status now
      if (r === 'spoken' || r === 'recorded') setSpeech({ utterance: u, status: 'done', atTop });
      else if (r === 'interrupted') setSpeech(null); // cut off on purpose — not an error
      else setSpeech({ utterance: u, status: r === 'unsupported' ? 'unsupported' : 'failed', atTop });
    });
  };

  const onTap = (tile: Tile) => {
    if (arranging) {
      // While arranging, folders still open (to arrange other pages); words don't speak.
      if (tile.linkTo) setStack((st) => [...st.filter((p) => p !== tile.linkTo), tile.linkTo!]);
      return;
    }
    // Optional guard against accidental double taps (Parent Mode → Mimzi Voice).
    const now = Date.now();
    if (settings.repeatGuardMs > 0 && lastTap.current.id === tile.id && now - lastTap.current.at < settings.repeatGuardMs) return;
    lastTap.current = { id: tile.id, at: now };
    if (settings.haptics && 'vibrate' in navigator) navigator.vibrate?.(15);
    if (tile.linkTo) {
      setStack((st) => [...st.filter((p) => p !== tile.linkTo), tile.linkTo!]);
      if (settings.speakFolders) play({ text: tile.label, speak: spokenFor(tile), lang: tile.lang }, false);
      return;
    }
    const u: Utterance = { text: tile.speak || tile.label, speak: spokenFor(tile), lang: tile.lang, audioUrl: tile.audioId ? mediaUrls[tile.audioId] : undefined };
    setLastSpokenRaw(u);
    if (settings.showSentenceBar) {
      dispatch({ type: 'add', item: { tileId: tile.id, label: tile.label, speak: spokenFor(tile) } });
    }
    if (settings.speakOnTap) play(u, true);
  };

  const speakSentence = () => {
    const text = sentenceText(sentence);
    if (!text) return;
    const u: Utterance = { text, speak: text };
    setLastSpokenRaw(u);
    play(u, true);
  };

  /** My Day and other screens: say a phrase (shown on My Day while it is said). */
  const say = (text: string) => {
    const u: Utterance = { text, speak: text };
    if (!settings.showSentenceBar) setLastSpokenRaw(u);
    play(u, !settings.showSentenceBar);
  };

  const replay = () => {
    if (lastSpoken) play(lastSpoken, true);
  };

  if (store.status === 'loading') {
    return (
      <div className="app-loading" role="status">
        Loading Mimzi…
      </div>
    );
  }
  if (store.status === 'error') {
    return (
      <div className="app-error" role="alert">
        <h1>Mimzi couldn’t open its saved words</h1>
        <p>{store.error}</p>
        <p>Private browsing can block storage. Open Mimzi in a normal Safari or Chrome window and try again.</p>
        <button type="button" className="btn" onClick={() => location.reload()}>
          Try again
        </button>
      </div>
    );
  }

  if (view === 'parent') {
    return (
      <ParentMode
        start={parentStart}
        onArrangeBoard={() => {
          setParentStart(undefined);
          setArranging(true);
          setView('talk');
        }}
        onExit={() => {
          setParentStart(undefined);
          setView('talk');
        }}
      />
    );
  }

  // Quick words are chosen on their own: hiding a word on its vocabulary page never removes
  // the child's quick way to say it (only deleting the word does).
  const quickTiles = settings.quickTileIds
    .map((id) => tilesById.get(id))
    .filter((t): t is Tile => Boolean(t && !t.deletedAt));

  let boardTiles: Tile[] = [];
  let boardLabel = '';
  let emptyMessage: string | undefined;
  let slotted = true;
  let wordCount: number | undefined;
  const pageKey = view === 'talk' ? `cat:${categoryId}` : view;
  if (view === 'talk') {
    boardTiles = orderedTiles(tiles, categoryId);
    if (settings.compactWordPages?.includes(categoryId)) {
      boardTiles = compactBoardWords(boardTiles);
      wordCount = boardTiles.filter((tile) => !tile.linkTo).length;
      slotted = false;
    }
    boardLabel = categories.find((c) => c.id === categoryId)?.name ?? 'Words';
    emptyMessage =
      categoryId === 'food'
        ? 'A grown-up can add your foods and drinks with real photos in Parent Mode.'
        : 'No pictures here yet. A grown-up can add them in Parent Mode.';
  } else if (view === 'favorites') {
    const catOrder = new Map(categories.map((c) => [c.id, c.order]));
    boardTiles = orderFavorites(
      tiles.filter((t) => t.favorite && !t.deletedAt).sort((a, b) => (catOrder.get(a.categoryId) ?? 99) - (catOrder.get(b.categoryId) ?? 99) || a.order - b.order),
      settings.favoriteOrder,
    );
    boardLabel = 'Favorites';
    slotted = false;
    emptyMessage = 'No favorites yet. Tap Edit favorites to add words.';
  } else {
    boardTiles = orderedTiles(tiles, 'family');
    boardLabel = 'My People';
    emptyMessage = 'A grown-up can add family photos in Parent Mode.';
  }

  dropRef.current = (group, id, targetId) => {
    if (group === 'quick') {
      void store.updateSettings({ quickTileIds: moveTo(settings.quickTileIds, id, targetId) });
    } else if (group === 'nav') {
      void store.updateSettings({ navOrder: moveTo(navOrder(settings.navOrder), id as NavTab, targetId as NavTab) });
    } else if (view === 'favorites') {
      void store.updateSettings({ favoriteOrder: moveTo(boardTiles.map((t) => t.id), id, targetId) });
    } else {
      // A page (or My People): the words in the order shown, then any hidden ones keep their place after.
      const pageId = view === 'people' ? 'family' : categoryId;
      const all = orderedTiles(tiles, pageId);
      const shown = all.filter((t) => !t.hidden).map((t) => t.id);
      const next = [...moveTo(shown, id, targetId), ...all.filter((t) => t.hidden).map((t) => t.id)];
      void store.saveTileOrders(next.map((tid, i) => ({ id: tid, order: i })));
    }
  };

  return (
    <div
      ref={rootRef}
      className={`app child-view${arranging ? ' arranging' : ''}${settings.highContrast ? ' high-contrast' : ''}${settings.reducedMotion ? ' reduced-motion' : ''}${isPreview ? ' is-preview' : ''}`}
      inert={isPreview || undefined}
      style={{ ['--text-scale' as string]: settings.textScale, ['--quick-scale' as string]: settings.quickScale ?? 1, ['--tile-gap' as string]: `${settings.tileGap}px` }}
    >
      <header className="top-bar">
        {arranging ? (
          <div className="arrange-banner" role="status" data-testid="arrange-banner">
            <span>
              <strong>Arranging.</strong> Drag a picture, Quick Word or bottom tab onto another to move it there. Tap a folder or tab to arrange other pages.
            </span>
            <button type="button" className="btn btn-primary" onClick={() => setArranging(false)} data-testid="arrange-done">
              Done
            </button>
          </div>
        ) : settings.showSentenceBar ? (
          <SentenceBar
            items={sentence}
            tilesById={tilesById}
            mediaUrls={mediaUrls}
            onSpeak={speakSentence}
            onBackspace={() => dispatch({ type: 'backspace' })}
            onClear={() => dispatch({ type: 'clear' })}
          />
        ) : (
          <SpokenBar text={lastSpoken?.text ?? ''} onReplay={replay} />
        )}
        {speech && (speech.status === 'failed' || speech.status === 'unsupported') && view !== 'myday' && (
          <div className="speech-fail" role="alert" data-testid="speech-fail">
            <span>
              {speech.status === 'unsupported' ? 'This device can’t speak right now' : 'Mimzi couldn’t say'} “{speech.utterance.text}”.
              {speech.atTop && shownAtTop(speech.utterance.text) ? ' The words are shown at the top of the screen.' : ''}
            </span>
            {speech.status === 'failed' && (
              <button type="button" className="btn small" onClick={() => play(speech.utterance, speech.atTop)}>
                Try again
              </button>
            )}
            <button type="button" className="btn btn-quiet small" onClick={() => setSpeech(null)} aria-label="Dismiss">
              <Icon name="close" />
            </button>
          </div>
        )}
      </header>

      {view === 'talk' && settings.pageList !== 'hide' && (
        <nav className="category-bar" aria-label="Word groups">
          {visibleCategories.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`category-btn tile-${c.color}${c.id === categoryId ? ' category-on' : ''}`}
              aria-pressed={c.id === categoryId}
              onClick={() => setCategoryId(c.id)}
            >
              <span className="category-icon">
                <TileFace symbol={c.symbol} label={c.name} />
              </span>
              <span className="category-name">{c.name}</span>
            </button>
          ))}
        </nav>
      )}

      <main className="board-area">
        {view === 'myday' ? (
          <MyDayView say={say} speech={speech} onRetry={() => speech && play(speech.utterance, speech.atTop)} onEdit={(tool, card) => setQuickEdit({ tool, card })} />
        ) : (
        <div className="board-wrap">
        {view === 'talk' && (
          <div className="page-toolbar" role="toolbar" aria-label="Pages">
            <button type="button" className="page-btn" onClick={() => setStack((st) => (st.length > 1 ? st.slice(0, -1) : st))} disabled={stack.length <= 1} aria-label="Back">
              <Icon name="back" /> Back
            </button>
            <button type="button" className="page-btn" onClick={() => {
                // Home always opens the first Home page (core words + first folders).
                setStack([HOME_PAGE]);
                setPages((s) => ({ ...s, [`cat:${HOME_PAGE}`]: 0 }));
              }}
              disabled={categoryId === HOME_PAGE && !(pages[`cat:${HOME_PAGE}`] > 0)}
              aria-label="Home"
            >
              <Icon name="home" /> Home
            </button>
            {settings.pageList !== 'hide' && (
              <button type="button" className="page-btn groups-btn" onClick={() => setGroupsOpen(true)} aria-haspopup="dialog" data-testid="groups-btn">
                <Icon name="steps" /> Groups
              </button>
            )}
            <h2 className="page-title" data-testid="page-title">{boardLabel}</h2>
            <button type="button" className="page-btn" onClick={() => editInParent({ tab: 'words', categoryId })} data-testid="edit-page-btn" aria-label="Edit this page’s words (grown-ups)">
              <Icon name="edit" /> Edit
            </button>
          </div>
        )}
        {view === 'people' && (
          <div className="page-toolbar">
            <h2 className="page-title">My People</h2>
            <button type="button" className="page-btn" onClick={() => editInParent({ tab: 'words', categoryId: 'family' })} data-testid="edit-people-btn" aria-label="Edit My People (grown-ups)">
              <Icon name="edit" /> Edit people
            </button>
          </div>
        )}
        {view === 'favorites' && (
          <div className="page-toolbar">
            <h2 className="page-title">Favorites</h2>
            <button type="button" className="page-btn" onClick={() => setFavoritesOpen(true)} aria-haspopup="dialog">Edit favorites</button>
            <button type="button" className="page-btn" onClick={() => editInParent({ tab: 'words', categoryId: '__favorites' })} data-testid="edit-favorite-words-btn" aria-label="Change the favorite words' pictures and names (grown-ups)">
              <Icon name="edit" /> Pictures & names
            </button>
          </div>
        )}
        <Board
          slotted={slotted}
          tiles={boardTiles}
          grid={settings.grid}
          auto={settings.layoutMode === 'fixed' && wordCount === undefined ? undefined : { textScale: settings.textScale, tileScale: settings.tileScale ?? 1, maxGap: settings.tileGap, wordCount, onePage: settings.onePage ?? true }}
          anchor={pages[pageKey] ?? 0}
          onAnchor={(slot) => setPages((s) => ({ ...s, [pageKey]: slot }))}
          onTap={onTap}
          mediaUrls={mediaUrls}
          label={boardLabel}
          emptyMessage={emptyMessage}
        />
        </div>
        )}
      </main>

      <aside className="quick-bar" aria-label="Quick words" data-count={quickTiles.length} style={{ ['--quick-count' as string]: Math.max(1, quickTiles.length) }}>
        {quickTiles.map((t) => (
          <TileButton key={t.id} tile={t} photoUrl={t.photoId ? mediaUrls[t.photoId] : undefined} onTap={onTap} compact />
        ))}
      </aside>

      <nav className="main-nav" aria-label="Main">
        {navOrder(settings.navOrder)
          .filter((id) => id === 'talk' || !(settings.navHidden ?? []).includes(id))
          .map((id) => {
            const meta = { talk: ['talk', 'Talk'], myday: ['day', 'My Day'], favorites: ['star', 'Favorites'], people: ['people', 'My People'] }[id] as [string, string];
            return (
              <button key={id} type="button" className={`nav-btn${view === id ? ' nav-on' : ''}`} onClick={() => setView(id)} aria-current={view === id ? 'page' : undefined} data-arrange-id={id} data-arrange-group="nav">
                <Icon name={meta[0]} size={26} /> {meta[1]}
              </button>
            );
          })}
        <HoldButton
          className="nav-btn nav-parent"
          label="Grown-ups: Parent Mode (asks for the PIN)"
          onHold={() => setGateOpen(true)}
          onTap={() => setGateOpen(true)}
        >
          <Icon name="lock" size={26} /> {wordsToReview ? 'Grown-ups · Words ready' : 'Grown-ups'}
        </HoldButton>
      </nav>

      {groupsOpen && (
        <GroupsSheet
          categories={visibleCategories}
          current={categoryId}
          onClose={() => setGroupsOpen(false)}
          onPick={(id) => {
            setCategoryId(id);
            setGroupsOpen(false);
          }}
        />
      )}
      {favoritesOpen && <FavoritesEditor onClose={() => setFavoritesOpen(false)} />}
      {quickEdit && (
        <QuickScheduleEditor
          tool={quickEdit.tool}
          initialCard={quickEdit.card}
          onClose={() => setQuickEdit(null)}
          onMore={() => {
            setScheduleEdit(quickEdit.tool);
            setQuickEdit(null);
          }}
        />
      )}
      {scheduleEdit && <ScheduleEditor initial={scheduleEdit} onClose={() => setScheduleEdit(null)} />}

      {gateOpen && (
        <ParentGate
          onCancel={() => {
            setGateOpen(false);
            setParentStart(undefined);
          }}
          onUnlock={() => {
            setGateOpen(false);
            setView('parent');
          }}
        />
      )}
    </div>
  );
}
