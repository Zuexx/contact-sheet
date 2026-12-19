import { useCallback, useState } from "react";
import { commands, events, type Candidate, type ImportEvent, type ImportJob, type ImportSummary } from "../ipc/bindings";
import { defaultChoices, jobsFor, sourceLabel, type Choice } from "../importPlan";
import { batchHasRenders } from "../series";

export type ImportState =
  | { kind: "closed" }
  | { kind: "scanning"; source: string }
  | { kind: "review"; source: string; candidates: Candidate[]; choices: Record<string, Choice>; series: string | null }
  | { kind: "running"; source: string; candidates: Candidate[]; jobs: ImportJob[]; events: ImportEvent[]; cancelling: boolean }
  | { kind: "finished"; source: string; candidates: Candidate[]; jobs: ImportJob[]; events: ImportEvent[]; summary: ImportSummary }
  | { kind: "failed"; error: string };

export interface ImportApi {
  state: ImportState;
  pick(folders: boolean): Promise<void>;
  choose(source: string, choice: Choice): void;
  chooseSeries(series: string | null): void;
  run(): Promise<void>;
  cancel(): Promise<void>;
  close(): void;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function useImport(onImported: () => Promise<void>): ImportApi {
  const [state, setState] = useState<ImportState>({ kind: "closed" });

  const pick = useCallback(async (folders: boolean) => {
    try {
      const paths = await commands.pickImport(folders);
      if (paths.length === 0) return;
      const source = sourceLabel(paths);
      setState({ kind: "scanning", source });
      const candidates = await commands.scanImport(paths);
      setState({ kind: "review", source, candidates, choices: defaultChoices(candidates), series: null });
    } catch (e) {
      setState({ kind: "failed", error: message(e) });
    }
  }, []);

  const choose = useCallback((source: string, choice: Choice) => {
    setState((s) => (s.kind === "review" ? { ...s, choices: { ...s.choices, [source]: choice } } : s));
  }, []);

  const chooseSeries = useCallback((series: string | null) => {
    setState((s) => (s.kind === "review" ? { ...s, series } : s));
  }, []);

  const run = useCallback(async () => {
    if (state.kind !== "review") return;
    const { source, candidates } = state;
    const jobs = jobsFor(candidates, state.choices);
    const series = batchHasRenders(candidates, state.choices) ? state.series : null;
    setState({ kind: "running", source, candidates, jobs, events: [], cancelling: false });
    const unlisten = await events.importEvent.listen(({ payload }) => {
      setState((s) => (s.kind === "running" ? { ...s, events: [...s.events, payload] } : s));
    });
    try {
      const summary = await commands.runImport(jobs, series);
      setState((s) => (s.kind === "running" ? { kind: "finished", source, candidates, jobs, events: s.events, summary } : s));
    } catch (e) {
      setState({ kind: "failed", error: message(e) });
    } finally {
      unlisten();
      await onImported();
    }
  }, [state, onImported]);

  const cancel = useCallback(async () => {
    setState((s) => (s.kind === "running" ? { ...s, cancelling: true } : s));
    await commands.cancelImport();
  }, []);

  const close = useCallback(() => setState({ kind: "closed" }), []);

  return { state, pick, choose, chooseSeries, run, cancel, close };
}
