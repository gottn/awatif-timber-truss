// A truss through core's engine to its report, for a model's `report` export:
// the live app's Report button and `analyze.mjs --report` call that export with
// the plugin's createEngine and the awatif version it runs.
import pkg from "../../package.json";
import { designTruss } from "../truss/design";
import type { Analysis, TrussModel } from "../truss/model";
import { inputHash } from "./hash";
import { type ReportMeta, renderReport } from "./report";

export type Engine = {
  getAll(): Analysis & { activeLoad: string | null };
  next(): Promise<Analysis>;
  setActiveLoad(name: string | null): void;
};
export type CreateEngine = (model: TrussModel) => Promise<Engine>;

// Core's id shapes (a list, [id, value] pairs or a Map) as a list by id; the live
// app keeps pairs. The design numbers points and lines from 1 without gaps.
type Ided<T> = T[] | [number, T][] | Map<number, T>;
function dense<T>(ided: Ided<T>, what: string): T[] {
  const pairs: [number, T][] = ided instanceof Map
    ? [...ided.entries()]
    : ided.length && ided.every((e) => Array.isArray(e) && e.length === 2 && Array.isArray(e[1]))
      ? (ided as [number, T][])
      : (ided as T[]).map((v, i) => [i + 1, v]);
  const sorted = [...pairs].sort((a, b) => a[0] - b[0]);
  if (sorted.some(([id], i) => id !== i + 1))
    throw new Error(`The ${what} are not numbered 1 to ${sorted.length}; fold the edits into model.ts and renumber before the report`);
  return sorted.map(([, v]) => v);
}

export async function designAndReport(input: TrussModel, createEngine: CreateEngine, meta: Omit<ReportMeta, "inputHash">) {
  const model = { ...input, points: dense(input.points as Ided<TrussModel["points"][number]>, "points"), lines: dense(input.lines as Ided<TrussModel["lines"][number]>, "lines") };
  const engine = await createEngine(model);
  const analyze = async (name: string) => {
    if (engine.getAll().activeLoad === name) return engine.getAll();
    const next = engine.next();
    engine.setActiveLoad(name);
    return next;
  };
  const design = await designTruss(model, analyze);
  return { design, html: renderReport(design, model, { ...meta, inputHash: await inputHash(model) }) };
}

// The tool as the report names it: name, version, repo and commit from the
// tool.lock.json that the plugin's add-tool writes beside the files it copies in.
// Without one (run from the tool's own repo) the report flags it as unregistered.
export type ToolLock = { name: string; version: string; repo: string; commit: string };
export function toolMeta(lock?: ToolLock): ReportMeta["tool"] {
  return lock ? { name: lock.name, version: lock.version, repo: lock.repo, commit: lock.commit } : { name: pkg.name, version: pkg.version };
}
