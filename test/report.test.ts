// The report prints every check the design made, with its numbers, and the
// things an engineer signs for: scope, assumptions, approvals, traceability.
import { beforeAll, describe, expect, test } from "vitest";
import { createEngine } from "awatif/plugin/skills/awatif-model/scripts/engine";
import model, { assumptions, project } from "../examples/fink-truss/model";
import pkg from "../package.json";
import { COVERS, REFUSES, canonical, designTruss, inputHash, renderReport, toolMeta, type Analysis, type Check, type ReportMeta, type TrussDesign } from "../src";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
let design: TrussDesign;
let meta: ReportMeta;
let html: string;

beforeAll(async () => {
  const engine = await createEngine(model);
  const analyze = async (name: string): Promise<Analysis> => {
    if (engine.getAll().activeLoad === name) return engine.getAll();
    const next = engine.next();
    engine.setActiveLoad(name);
    return next;
  };
  design = await designTruss(model, analyze);
  meta = {
    project, assumptions,
    tool: { name: pkg.name, version: pkg.version },
    core: "@awatif/components 3.4.0 (madil4/awatif 0ed0aa35)",
    inputHash: await inputHash(model),
    generated: "2026-11-29 12:00 UTC",
  };
  html = renderReport(design, model, meta);
});

describe("the report", () => {
  test("twelve sheets in order, and no value left unrendered", () => {
    expect(html.startsWith("<!doctype html>")).toBe(true);
    const at = Array.from({ length: 12 }, (_, i) => html.indexOf(`id="sheet-${i + 1}"`));
    expect(at.every((x) => x > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(html).not.toMatch(/undefined|NaN|\[object Object\]|Infinity/);
  });

  test("every check the design made, with its clause and its substituted numbers", () => {
    const checks: Check[] = [...design.members.flatMap((m) => m.checks), ...design.joints.flatMap((j) => j.checks), ...design.bearings, ...design.sls];
    expect(checks.length).toBeGreaterThan(50);
    for (const c of checks) {
      expect(html).toContain(esc(c.clause));
      expect(html, c.id).toContain(esc(c.substituted));
    }
  });

  test("the summary names every member and joint, and the verdict says it fails", () => {
    for (const name of [...design.members.map((m) => m.name), ...design.joints.map((j) => j.name)]) expect(html).toContain(esc(name));
    expect(html).toContain("✗ Fails.</span> 12 of");
    expect(html).toContain(`<b>heel</b> at ${design.utilization.toFixed(3)}`);
  });

  test("what it leaves out, what it assumed, and what the engineer must approve", () => {
    for (const r of REFUSES) expect(html).toContain(esc(r));
    for (const a of assumptions) expect(html).toContain(esc(a));
    expect(html).toContain(`The ${assumptions.length} project assumptions at the top of this sheet.`);
    expect(html).toContain("Items for the engineer's approval");
  });

  test("traceability: the tool, not from the registry, the input hash, the sign-off rows", () => {
    expect(html).toContain(`${pkg.name} ${pkg.version}`);
    expect(html).toContain("Not from the registry");
    expect(html).toContain("The tool was not added from the registry");
    expect(html).toContain(meta.inputHash);
    expect(html).toContain(`Input ${meta.inputHash.slice(0, 12)}`); // on every printed page
    for (const role of ["Prepared by", "Checked by", "Approved by"]) expect(html).toContain(`<td>${role}</td>`);
  });

  test("traceability from add-tool's lock: repo and commit, no flag", () => {
    const commit = "0123456789abcdef0123456789abcdef01234567";
    const tool = toolMeta({ name: pkg.name, version: "1.0.0", repo: "gottn/awatif-timber-truss", commit });
    const traced = renderReport(design, model, { ...meta, tool });
    expect(traced).toContain(`${pkg.name} 1.0.0`);
    expect(traced).toContain(`github.com/gottn/awatif-timber-truss at commit <span class="mono">${commit}</span>`);
    expect(traced).not.toContain("Not from the registry");
    expect(traced).not.toContain("The tool was not added from the registry");
    expect(toolMeta()).toEqual({ name: pkg.name, version: pkg.version });
  });

  test("text from the model is escaped", () => {
    const hostile = renderReport(design, model, { ...meta, project: { title: '<script>alert("x")</script>' } });
    expect(hostile).not.toContain("<script>alert");
    expect(hostile).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
    // the page header carries the title inside <style>, where it must not close the element
    const breakout = renderReport(design, model, { ...meta, project: { title: "</style><img src=x onerror=alert(1)>" } });
    expect(breakout).not.toContain("</style><img");
    expect(breakout.match(/<\/style>/g)).toHaveLength(1);
  });
});

describe("input hash", () => {
  test("canonical JSON sorts keys and leaves out the plugins", () => {
    expect(canonical({ b: 1, a: [2, { d: 3, c: 4 }], plugins: [() => 1] })).toBe('{"a":[2,{"c":4,"d":3}],"b":1}');
  });
  test("any changed input changes it", async () => {
    const hash = await inputHash(model);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(await inputHash(model)).toBe(hash);
    expect(await inputHash({ ...model, truss: { ...model.truss, span: 9.61 } })).not.toBe(hash);
  });
});

test("package.json's registry fields state what scope.ts states", () => {
  expect(pkg.awatif.covers).toEqual(COVERS);
  expect(pkg.awatif.refuses).toEqual(REFUSES);
});
