import { useCallback, useMemo, useState } from "react";
import { FirstRun } from "./components/FirstRun";
import { Grid } from "./components/Grid";
import { Posts } from "./components/Posts";
import { EditPanel } from "./components/EditPanel";
import { ImportDialog } from "./components/ImportDialog";
import { PublishDialog } from "./components/PublishDialog";
import { Single } from "./components/Single";
import { Toolbar } from "./components/Toolbar";
import { useImport } from "./hooks/useImport";
import { usePublish } from "./hooks/usePublish";
import { pendingCount, tally } from "./commitMessage";
import { useLibrary } from "./hooks/useLibrary";
import { useLibraryKeys } from "./hooks/useLibraryKeys";
import { tr } from "./i18n";
import { nextAfterRemoval } from "./removal";
import { backToGrid, enterSingle, neighbor, newestFirst, select, type Mode, type View } from "./library";

export default function App() {
  const library = useLibrary();
  const { state } = library;
  const [view, setView] = useState<View>({ mode: "grid", current: null, post: null });
  const importer = useImport(library.reload);
  const publisher = usePublish(library.reload, state.kind === "ready");

  const photos = useMemo(() => (state.kind === "ready" ? newestFirst(state.photos) : []), [state]);
  const order = useMemo(() => photos.map((p) => p.id), [photos]);
  const current = photos.find((p) => p.id === view.current) ?? photos[0] ?? null;
  const shown: View = { ...view, current: current?.id ?? null };

  const enter = useCallback(() => setView((v) => enterSingle({ ...v, current: v.current ?? order[0] ?? null })), [order]);
  const back = useCallback(() => setView(backToGrid), []);
  const step = useCallback((delta: 1 | -1) => setView((v) => {
    const next = neighbor(order, v.current ?? order[0] ?? null, delta);
    return next === null ? v : select(v, next);
  }), [order]);
  useLibraryKeys({ mode: shown.mode, enter, back, step, paused: shown.mode === "posts" || importer.state.kind !== "closed" || publisher.open });
  const selectPost = useCallback((post: string | null) => setView((v) => ({ ...v, post })), []);
  const pending = state.kind === "ready" ? state.pending : null;
  const { reload } = library;
  const postFilesChanged = useCallback((name: string | null) => {
    const path = name === null ? null : `site/src/content/posts/${name}.md`;
    if (path === null || pending === null || !pending.some((c) => c.path === path)) void reload();
  }, [pending, reload]);

  if (state.kind === "loading") return <main className="loading" />;
  if (state.kind === "choose") return <FirstRun error={state.error} onPick={() => void library.pick()} />;

  const pickMode = (mode: Mode) => setView((v) => {
    if (mode === "posts") return { ...v, mode };
    return mode === "grid" ? backToGrid(v) : enterSingle({ ...v, current: current?.id ?? null });
  });
  const choose = (id: string) => setView((v) => select(v, id));
  const open = (id: string) => setView((v) => enterSingle(select(v, id)));
  const removed = (id: string) => {
    const next = nextAfterRemoval(order, id);
    setView((v) => ({ ...v, mode: next === null ? "grid" : v.mode, current: next }));
    void library.reload();
  };

  return (
    <div className="app">
      <Toolbar
        count={photos.length}
        totalBytes={state.totalBytes}
        unreadable={state.unreadable}
        mode={shown.mode}
        canSingle={current !== null}
        repo={state.repo}
        onMode={pickMode}
        onPick={library.pick}
        onImport={(folders) => void importer.pick(folders)}
        pendingCount={pendingCount(tally(state.pending))}
        phase={publisher.phase}
        progress={publisher.progress}
        onPublish={() => void publisher.show()}
      />
      <Posts key={state.repo} active={shown.mode === "posts"} current={view.post} onSelect={selectPost} onFilesChanged={postFilesChanged} />
      {shown.mode === "posts" ? null : shown.mode === "single" && current !== null ? (
        <Single photos={photos} photo={current} unpublished={state.unpublished} onSelect={choose} onSaved={library.saved} onRemoved={removed} />
      ) : (
        <div className="library">
          <Grid photos={photos} unpublished={state.unpublished} current={shown.current} onSelect={choose} onOpen={open} />
          {current === null
            ? <aside className="edit empty">{tr("匯入照片後在這裡寫標題和說明")}</aside>
            : <EditPanel key={current.id} photo={current} preview onSaved={library.saved} onRemoved={removed} />}
        </div>
      )}
      <ImportDialog api={importer} />
      <PublishDialog api={publisher} />
    </div>
  );
}
