import { useCallback, useMemo, useState } from "react";
import { FirstRun } from "./components/FirstRun";
import { Grid } from "./components/Grid";
import { Posts } from "./components/Posts";
import { EditPanel } from "./components/EditPanel";
import { ImportDialog } from "./components/ImportDialog";
import { PublishDialog } from "./components/PublishDialog";
import { Single } from "./components/Single";
import { Toolbar } from "./components/Toolbar";
import { UpdateDialog } from "./components/Update";
import { useUpdate } from "./hooks/useUpdate";
import { useImport } from "./hooks/useImport";
import { usePublish } from "./hooks/usePublish";
import { usePostList } from "./hooks/usePostList";
import type { PostJump } from "./hooks/usePosts";
import { usesOf, type PostUses } from "./postUse";
import { pendingCount, tally } from "./commitMessage";
import { useLibrary } from "./hooks/useLibrary";
import { useStats } from "./hooks/useStats";
import { sortPhotos, type Sort } from "./stats";
import { useLibraryKeys } from "./hooks/useLibraryKeys";
import { tr } from "./i18n";
import { nextAfterRemoval } from "./removal";
import type { SeriesBook } from "./series";
import { backToGrid, enterSingle, neighbor, select, type Mode, type View } from "./library";

export default function App() {
  const library = useLibrary();
  const updater = useUpdate();
  const { state } = library;
  const [view, setView] = useState<View>({ mode: "grid", current: null, post: null });
  const importer = useImport(library.reload);
  const { seriesSaved, seriesRenamed } = library;
  const ready = state.kind === "ready";
  const { refreshPending } = library;
  const postFilesChanged = useCallback(() => void refreshPending(), [refreshPending]);
  const postList = usePostList(ready, state.kind === "ready" ? state.repo : null, postFilesChanged);
  const { reload: reloadLibrary } = library;
  const { refresh: refreshPosts } = postList;
  const reloadAll = useCallback(async () => {
    await Promise.all([reloadLibrary(), refreshPosts()]);
  }, [reloadLibrary, refreshPosts]);
  const publisher = usePublish(reloadAll, ready);
  const [jump, setJump] = useState<PostJump | null>(null);

  const statsApi = useStats(state.kind === "ready" ? state.repo : null);
  const [sort, setSort] = useState<Sort>("taken");
  const photos = useMemo(() => (state.kind === "ready" ? sortPhotos(state.photos, sort, statsApi.stats) : []), [state, sort, statsApi.stats]);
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
  const photoIds = useMemo(() => new Set(order), [order]);
  const uses: PostUses = useMemo(() => ({
    posts: current === null ? [] : usesOf(postList.posts, current.id),
    open: (name: string) => {
      setView((v) => ({ ...v, mode: "posts", post: name }));
      setJump((j) => ({ name, seq: (j?.seq ?? 0) + 1 }));
    },
  }), [current, postList.posts]);

  if (state.kind === "loading") return <main className="loading" />;
  if (state.kind === "choose") return <FirstRun error={state.error} onPick={() => void library.pick()} />;
  const book: SeriesBook = { list: state.series, published: state.publishedSeries, error: state.seriesError, saved: seriesSaved, renamed: seriesRenamed };

  const pickMode = (mode: Mode) => {
    if (mode !== "posts" && shown.mode === "posts") void refreshPosts();
    setView((v) => {
      if (mode === "posts") return { ...v, mode };
      return mode === "grid" ? backToGrid(v) : enterSingle({ ...v, current: current?.id ?? null });
    });
  };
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
        update={updater}
        sort={sort}
        onSort={setSort}
        stats={statsApi}
      />
      <Posts key={state.repo} photos={photos} active={shown.mode === "posts"} current={view.post} jump={jump} outsideEdits={postList.edits} onSelect={selectPost} onFilesChanged={postFilesChanged} />
      {shown.mode === "posts" ? null : shown.mode === "single" && current !== null ? (
        <Single photos={photos} photo={current} unpublished={state.unpublished} onSelect={choose} onSaved={library.saved} onRemoved={removed} uses={uses} series={book} stats={statsApi} />
      ) : (
        <div className="library">
          <Grid photos={photos} unpublished={state.unpublished} current={shown.current} onSelect={choose} onOpen={open} flat={sort !== "taken"} />
          {current === null
            ? <aside className="edit empty">{tr("匯入照片後在這裡寫標題和說明")}</aside>
            : <EditPanel key={current.id} photo={current} preview onSaved={library.saved} onRemoved={removed} uses={uses} photos={photos} series={book} stats={statsApi} />}
        </div>
      )}
      <ImportDialog api={importer} series={book} photos={photos} />
      <PublishDialog api={publisher} posts={postList} photoIds={photoIds} />
      <UpdateDialog api={updater} />
    </div>
  );
}
