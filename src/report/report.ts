// The calculation report for sign-off: one self-contained HTML file of A4 sheets
// laid out Ref. | Calculation | Output. It prints the design's own check records,
// so the numbers are the ones the tool checked.
import { type Check, fmt } from "../check";
import { psiOf } from "../combinations";
import { kdefPlywood, kdefSolid, kmodSolid, type Duration } from "../factors";
import { timber } from "../member/materials";
import { REFUSES } from "../scope";
import type { TrussDesign } from "../truss/design";
import { lineLength, paramsOf } from "../truss/forces";
import type { TrussModel } from "../truss/model";
import { kdefJoint } from "../truss/sls";
import { elevation, jointFigure } from "./figures";
import { style } from "./style";

export type ReportMeta = {
  project: { title: string; number?: string; client?: string; location?: string; revision?: string };
  tool: { name: string; version: string; repo?: string; commit?: string }; // repo and commit from add-tool's tool.lock.json; none when not from the registry
  core: string; // e.g. "@awatif/components 3.4.0 (madil4/awatif 0ed0aa35)"
  inputHash: string; // inputHash(model)
  generated: string; // ISO 8601, given so the same inputs give the same report
  url?: string; // where the app is shared
  assumptions?: string[]; // the project's own assumptions, each an item for approval
};

const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const ratio = (c: Check) => c.utilization / c.limit;
const status = (r: number) => (r <= 1 + 1e-9 ? `<span class="status pass">✓ Passes</span>` : `<span class="status fail">✗ Fails</span>`);
const bar = (r: number) => `<span class="bar"><i class="${r > 1 ? "over" : ""}" style="width:${(Math.min(r, 1.5) / 1.5) * 100}%"></i><b></b></span>`;
const num = (x: number, unit = "") => `${esc(fmt(x))}${unit ? ` ${esc(unit)}` : ""}`;
const sheet = (n: number, title: string, body: string) => `<section class="sheet" id="sheet-${n}"><h2>${n}. ${esc(title)}</h2>${body}</section>`;
const table = (head: string[], rows: (string | number)[][], numeric: number[] = []) =>
  `<table><tr>${head.map((h, i) => `<th${numeric.includes(i) ? ' class="num"' : ""}>${esc(h)}</th>`).join("")}</tr>${rows
    .map((r) => `<tr>${r.map((c, i) => `<td${numeric.includes(i) ? ' class="num"' : ""}>${typeof c === "number" ? num(c) : c}</td>`).join("")}</tr>`)
    .join("")}</table>`;
// equation numbers in the code's order: (6.2) before (6.13)
const order = (id: string) => {
  const [major, minor] = (id.match(/(\d+)\.(\d+)/) ?? ["", "99", "0"]).slice(1).map(Number);
  return major * 1000 + minor + (id.endsWith(" y") ? 0.5 : 0);
};
const util = (r: number) => r.toFixed(3); // utilisations always to three decimals
const nowrap = (s: string) => `<span class="nowrap">${s}</span>`;

export function checkBlock(c: Check): string {
  const r = ratio(c);
  const values = c.values
    .map((v) => `<tr><td class="ref">${esc(v.ref ?? "")}</td><td>${esc(v.symbol)} = ${num(v.value, v.unit)}</td><td class="out"></td></tr>`)
    .join("");
  const where = [c.at, c.combination].filter(Boolean).map(esc).join(" · ");
  return `<div class="block"><table>
<tr class="head"><td class="ref">${esc(c.clause)}</td><td>${esc(c.title)}${where ? `<br><span class="muted">${where}</span>` : ""}</td><td class="out">${status(r)}</td></tr>
${values}
<tr class="formula"><td class="ref"></td><td>${esc(c.formula)}</td><td class="out"></td></tr>
<tr class="result"><td class="ref"></td><td>${esc(c.substituted)}</td><td class="out">${util(c.utilization)} ${c.utilization <= c.limit + 1e-9 ? "≤" : "&gt;"} ${num(c.limit)}</td></tr>
</table></div>`;
}

export function renderReport(design: TrussDesign, model: TrussModel, meta: ReportMeta): string {
  const t = model.truss;
  const all = [...design.members.flatMap((m) => m.checks), ...design.joints.flatMap((j) => j.checks), ...design.bearings, ...design.sls];
  const failing = all.filter((c) => ratio(c) > 1 + 1e-9);
  const toolLine = `${meta.tool.name} ${meta.tool.version}`;
  const hash12 = meta.inputHash.slice(0, 12);
  const approvals = approvalItems(design, model, meta);

  const title = sheet(1, "Title and status", `
<h1>${esc(meta.project.title)}</h1>
<p class="muted">Timber roof truss: members and joints to EN 1995-1-1. ${esc(t.description)}, service class ${t.serviceClass}.</p>
<table class="titleblock">
<tr><td><span class="label">Project</span>${esc(meta.project.title)}</td><td><span class="label">Job no.</span>${esc(meta.project.number ?? "")}</td><td><span class="label">Client</span>${esc(meta.project.client ?? "")}</td><td><span class="label">Location</span>${esc(meta.project.location ?? "")}</td></tr>
<tr><td><span class="label">Revision</span>${esc(meta.project.revision ?? "")}</td><td><span class="label">Generated</span>${esc(meta.generated)}</td><td><span class="label">Prepared by</span></td><td><span class="label">Checked by</span></td></tr>
</table>
<div class="verdict ${failing.length ? "fail" : "pass"}">${failing.length
    ? `<span class="status fail">✗ Fails.</span> ${failing.length} of ${all.length} checks exceed their limits. The governing item is <b>${esc(design.governing)}</b> at ${util(design.utilization)}.`
    : `<span class="status pass">✓ Passes</span> every one of the ${all.length} checks this tool makes. The governing item is <b>${esc(design.governing)}</b> at ${util(design.utilization)}.`}
<br><span class="muted">${approvals.length} items need the engineer's approval (sheet 11). The report is not valid until it is checked and signed (sheet 12).</span></div>
<h3>Contents</h3>
<ol class="items">${["Title and status", "Summary", "Design basis", "Materials", "Geometry", "Loads and combinations", "Analysis", "Member checks", "Joints", "Deflection", "Assumptions, exclusions and approvals", "Traceability and sign-off"].map((s) => `<li>${esc(s)}</li>`).join("")}</ol>`);

  const summaryRows = [
    ...design.members.map((m) => [m.name, m.checks.find((c) => c.id === m.governing)!]),
    ...design.joints.map((j) => [j.name, j.checks.reduce((a, c) => (ratio(c) > ratio(a) ? c : a))]),
    ...design.bearings.map((b) => [b.id, b]),
    ...design.sls.map((s) => [`${s.id} at ${s.at}`, s]),
  ] as [string, Check][];
  const summary = sheet(2, "Summary", `
<p>The governing check of every member, joint, bearing and deflection, in its governing combination. The bar runs to 1.5; the mark is 1.0.</p>
${table(["Item", "Governing check", "Clause", "Combination", "Utilisation", ""], summaryRows.map(([name, c]) => [nowrap(esc(name)), esc(c.title), esc(c.clause), nowrap(esc(c.combination ?? "")), `${bar(ratio(c))} ${util(ratio(c))}`, status(ratio(c))]), [4])}`);

  const durations: Duration[] = ["permanent", "long-term", "medium-term", "short-term", "instantaneous"];
  const a = t.actions;
  const basis = sheet(3, "Design basis", `
${table(["Item", "Value", "Source"], [
    ["Design of timber structures", "EN 1995-1-1:2004+A1:2008", "the edition this tool's clauses are checked against"],
    ["Basis of design, combinations", "EN 1990:2002+A1:2005", esc(a.name)],
    ["Strength classes", "EN 338:2016", "Table 1"],
    ["Nationally determined parameters", esc(t.basis.name), "printed below; the project confirms them"],
    ["Service class", String(t.serviceClass), "2.3.1.3, the project's choice"],
    ["Consequence class factor KFI", num(a.KFI), "EN 1990 Annex B"],
  ])}
<h3>Partial factors and modification factors</h3>
${table(["Symbol", "Value", "Source"], [
    ["γM, solid timber", num(t.basis.gammaM.timber), "EN 1995-1-1 Table 2.3"],
    ["γM, plywood", num(t.basis.gammaM.plywood), "Table 2.3"],
    ["γM, connections", num(t.basis.gammaM.connection), "Table 2.3"],
    ["γG,sup / γG,inf", `${num(a.gammaG.sup)} / ${num(a.gammaG.inf)}`, "EN 1990 Table A1.2(B)"],
    ["γQ", num(a.gammaQ), "Table A1.2(B)"],
    ["ULS expressions", esc(a.uls === "6.10" ? "eq. (6.10)" : `eqs (6.10a) and (6.10b), ξ = ${fmt(a.xi)}`), "EN 1990 6.4.3.2"],
    [`kmod, service class ${t.serviceClass}`, durations.map((d) => `${esc(d)} ${num(kmodSolid(t.serviceClass, d))}`).join(", "), "Table 3.1, solid timber and plywood"],
    ["kdef, solid timber / plywood", `${num(kdefSolid(t.serviceClass))} / ${num(kdefPlywood(t.serviceClass))}`, "Table 3.2"],
    ["kcr", num(t.basis.kcr), "6.1.7(2)"],
    ["Deflection limits", `winst ≤ L/${t.basis.deflection.inst}, wnet,fin ≤ L/${t.basis.deflection.netFin}`, "7.2, Table 7.2 ranges"],
  ])}
<h3>Load cases</h3>
${table(["Case", "Action", "Load duration", "ψ0", "ψ1", "ψ2"], t.cases.map((c) => [esc(c.name), esc(c.action), esc(c.duration), ...psiOf(c).map((p) => (c.action === "permanent" ? "–" : num(p)))]), [3, 4, 5])}`);

  const used = new Map(t.members.map((m) => {
    const p = paramsOf(model, m.lines[0]);
    const tm = timber(p.material);
    return [tm.name, tm] as const;
  }));
  const materials = sheet(4, "Materials", `
<h3>Timber</h3>
${table(["Class", "fm,k", "ft,0,k", "fc,0,k", "fc,90,k", "fv,k", "E0,mean", "E0,05", "Gmean", "ρk", "ρmean", "Source"],
    [...used.values()].map((m) => [esc(m.name), m.fmk, m.ft0k, m.fc0k, m.fc90k, m.fvk, m.E0mean, m.E005, m.Gmean, m.rhok, m.rhomean, esc(m.source)]), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])}
<p class="muted">Strengths and stiffness in N/mm², densities in kg/m³.</p>
${t.joints.length ? `<h3>Joint materials and fasteners</h3>${table(["Joint", "Plates", "Fasteners", "Source"], t.joints.map((j) => j.kind === "nailed-plywood"
    ? [esc(j.name), `${esc(j.plywood.name)}: t ${num(j.plywood.t, "mm")}, ρk ${num(j.plywood.rhok)}, ρmean ${num(j.plywood.rhomean)} kg/m³, ft,0,k ${num(j.plywood.ft0k)}, fc,0,k ${num(j.plywood.fc0k)} N/mm²`, `smooth round nails ${num(j.nail.d)} × ${num(j.nail.length)} mm, fu ${num(j.nail.fu)} N/mm², head ${num(j.nail.head)} mm, not predrilled`, esc(j.plywood.source)]
    : [esc(j.name), `steel plates t ${num(j.plate.t, "mm")}, outer members`, `bolts M${num(j.bolt.d)}, fu ${num(j.bolt.fu)} N/mm², clearance ${num(j.bolt.clearance ?? 1, "mm")}`, "input"]))}` : ""}`);

  const members = t.members.map((m) => {
    const p = paramsOf(model, m.lines[0]);
    return [esc(m.name), esc(m.lines.join(", ")), `${num(p.b)} × ${num(p.h)}`, esc(timber(p.material).name), num(m.lines.reduce((s, l) => s + lineLength(model, l), 0)), `${num(p.lengths?.y ?? 0)} / ${num(p.lengths?.z ?? 0)} / ${num(p.lengths?.lateral ?? 0)}`];
  });
  const geometry = sheet(5, "Geometry", `
<div class="figure">${elevation(model, design)}<div class="caption">Elevation. Member labels are the governing utilisations from sheet 2.</div></div>
${table(["Member", "Lines", "Section b × h, mm", "Class", "Length, m", "Effective lengths y / z / lateral, m"], members, [4])}
${table(["Point", "x, m", "z, m", "Support"], model.points.map(([x, , z], i) => [String(i + 1), num(x), num(z), esc(model.supports.filter((s) => s.geometry.includes(i + 1)).map((s) => (s.params as { type?: string }).type ?? s.name).join(", "))]), [1, 2])}
<p class="muted">The truss lies in the xz plane, z up. Bending about y is bending in the truss plane, with h in it.</p>`);

  const inputs = t.inputs;
  const loads = sheet(6, "Loads and combinations", `
${inputs ? `<h3>Characteristic loads</h3>${table(["Load", "Given", "On the truss"], [
    ["Roof, permanent", `${num(inputs.loads.roof, "kN/m²")} of roof surface`, `${num(inputs.loads.roof)} × ${num(inputs.spacing)} = ${num(inputs.loads.roof * inputs.spacing, "kN/m")} along the top chord`],
    ["Ceiling, permanent", `${num(inputs.loads.ceiling, "kN/m²")} on plan`, `${num(inputs.loads.ceiling)} × ${num(inputs.spacing)} = ${num(inputs.loads.ceiling * inputs.spacing, "kN/m")} along the bottom chord`],
    ...(inputs.loads.snow ? [["Snow", `${num(inputs.loads.snow.load, "kN/m²")} on plan`, `${num(inputs.loads.snow.load)} × ${num(inputs.spacing)} × cos ${num(inputs.pitch)}° = ${num(inputs.loads.snow.load * inputs.spacing * Math.cos((inputs.pitch * Math.PI) / 180), "kN/m")} along the top chord`]] : []),
  ])}<p class="muted">Self-weight is part of the given permanent loads. Load derivation (EN 1991) is outside this tool.</p>` : ""}
<h3>Loads on the model</h3>
${table(["Load", "Case", "On", "Value"], model.loads.filter((l) => !l.loadCase?.startsWith("unit")).map((l) => {
    const p = l.params as { w?: number; Fz?: number; direction?: string };
    return [esc(l.name), esc(l.loadCase ?? ""), `${l.templateId === "point-load" ? "points" : "lines"} ${esc(l.geometry.join(", "))}`, l.templateId === "point-load" ? num(p.Fz ?? 0, "kN") : `${num(p.w ?? 0, "kN/m")} ${esc(p.direction ?? "")}`];
  }))}
<h3>Combinations</h3>
${table(["Combination", "Expression", "Factors", "Load duration", "kmod"], design.combinations.map((c) => [esc(c.name), esc(`EN 1990 eq. (${c.equation})`), esc(Object.entries(c.factors).map(([k, f]) => `${fmt(f)} ${k}`).join(" + ")), esc(c.duration), num(c.kmod)]), [4])}
<p class="muted">kmod follows the shortest load in each combination (3.1.3(2)). The unit load cases at points ${esc(t.deflection.join(", "))} serve the deflection by virtual work only.</p>`);

  const analysis = sheet(7, "Analysis", `
<p>Linear elastic frame analysis by Awatif (${esc(meta.core)}), with E0,mean and Gmean of each member. The chords are continuous between the heels and the apex, where they are hinged; the webs are pinned. Each chord line is meshed into elements; the axial force and the shear at an element end are rebuilt from the values at the element middles, which is exact under uniform load. Joints are rigid in this analysis; their slip enters only the deflection (sheet 10).</p>
${design.analysis.map((s) => {
    const R = s.reactions.reduce((sum, r) => sum + r.Fz, 0);
    return `<h3>${esc(s.combination)}</h3>
${table(["Member", "N min", "N max", "|V| max", "M min", "M max"], s.members.map((m) => [esc(m.name), m.N[0], m.N[1], m.V, m.M[0], m.M[1]]), [1, 2, 3, 4, 5])}
<p class="muted">kN and kNm; tension and sagging positive.</p>
${table(["Support", "Fx, kN", "Fz, kN"], s.reactions.map((r) => [`point ${r.point}`, r.Fx, r.Fz]), [1, 2])}
<p>Equilibrium: the reactions carry ${num(R, "kN")} against ${num(s.applied, "kN")} applied, a difference of ${num(Math.abs(R - s.applied), "kN")}.</p>`;
  }).join("")}`);

  const memberSheet = sheet(8, "Member checks", design.members.map((m) => {
    const p = paramsOf(model, m.lines[0]);
    return `<h3>${esc(m.name)}: ${esc(timber(p.material).name)} ${num(p.b)} × ${num(p.h)} mm, lines ${esc(m.lines.join(", "))}</h3>
<p class="muted">Effective lengths in the plane ${num(p.lengths?.y ?? 0, "m")}, out of it ${num(p.lengths?.z ?? 0, "m")}, lateral torsional ${num(p.lengths?.lateral ?? 0, "m")}. The worst station of each equation, over all combinations.</p>
${[...m.checks].sort((x, y) => order(x.id) - order(y.id)).map(checkBlock).join("")}`;
  }).join("") + `<h3>Bearings at the supports</h3>${design.bearings.length ? design.bearings.map(checkBlock).join("") : "<p>No bearing was specified.</p>"}`);

  const jointSheet = sheet(9, "Joints", design.joints.map((j) => {
    const spec = t.joints.find((s) => s.name === j.name)!;
    const groups = j.design.groups.map((g) => `<h3>${esc(j.name)}: forces on the fasteners in ${esc(g.name)}, ${esc(j.combination)}</h3>
${table(["No.", "x, mm", "y, mm", "|F|, kN", "α, °", "per plane, kN", "capacity, kN", "Utilisation", ""], g.fasteners.map((f, k) => [String(k + 1), f.local[0], f.local[1], f.magnitude, f.alpha, f.perPlane, f.capacity, `${bar(f.utilization)} ${util(f.utilization)}`, status(f.utilization)]), [1, 2, 3, 4, 5, 6, 7])}
<p class="muted">Group force (${num(g.force[0])}, ${num(g.force[1])}) kN, polar moment ${num(g.polar, "mm²")}, group moment ${num(g.moment / 1e3, "kNm")}. x is along the member from the joint point, y across it.</p>`).join("");
    return `<h3>${esc(j.name)} at point ${j.point}: ${esc(spec.kind === "nailed-plywood" ? "plywood gussets nailed from both sides" : "steel gussets, bolts in double shear")}</h3>
<div class="figure">${jointFigure(model, spec, j)}<div class="caption">${esc(j.name)}, mm. Fasteners numbered as in the tables; red ones exceed their capacity in ${esc(j.combination)}.</div></div>
${groups}
${[...j.checks].sort((x, y) => ratio(y) - ratio(x)).map(checkBlock).join("")}`;
  }).join("") || "<p>No joints were specified, so none is checked.</p>");

  const sls = sheet(10, "Deflection", `
<p>Instantaneous deflection from the characteristic combination (2.2.3(2)), final deflection by 2.2.3(5). The members' part comes from the analysis with mean stiffness. Each specified joint adds its fasteners' slip by virtual work: Σ F·F₁ / K over every fastener, under the load case and a unit load at the point, with Kser from Table 7.1. Bolt hole clearance is taken up once, as a slip of each bolt group along its permanent force (Table 7.1 note a). Creep uses kdef of the members (Table 3.2) and of each joint (2.3.2.2).</p>
${table(["Joint", "kdef"], t.joints.map((s) => [esc(s.name), num(kdefJoint(s, t.serviceClass))]), [1])}
${design.sls.map(checkBlock).join("")}`);

  const assumptions = sheet(11, "Assumptions, exclusions and approvals", `
<h3>Assumptions</h3>
<ul class="items">${[...(meta.assumptions ?? []), ...design.notes].map((s) => `<li>${esc(s)}</li>`).join("")}</ul>
<h3>Not checked by this tool</h3>
<ul class="items">${REFUSES.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>
<h3>Items for the engineer's approval</h3>
<ul class="items check">${approvals.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>`);

  const trace = sheet(12, "Traceability and sign-off", `
${table(["Item", "Value"], [
    ["Tool", esc(toolLine)],
    ["Tool source", meta.tool.repo && meta.tool.commit
      ? `github.com/${esc(meta.tool.repo)} at commit <span class="mono">${esc(meta.tool.commit)}</span>, every file checked against the registry's SHA-256 when it was added`
      : `<span class="status note">! Not from the registry:</span> no repo or commit, so this report cannot be traced to an approved version.`],
    ["Analysis", esc(meta.core)],
    ["Design input, SHA-256", `<span class="mono">${esc(meta.inputHash)}</span>`],
    ["App", esc(meta.url ?? "not given")],
    ["Generated", esc(meta.generated)],
  ])}
<p>This report was produced by ${esc(toolLine)} from the design input named by its hash. Any change to the inputs gives a different hash and makes this report void. The tool does the arithmetic of the checks it lists; the engineer who signs below takes responsibility for the design, including the items on sheet 11.</p>
<table class="sign"><tr><th>Role</th><th>Name</th><th>Signature</th><th>Date</th></tr>
${["Prepared by", "Checked by", "Approved by"].map((r) => `<tr><td>${esc(r)}</td><td></td><td></td><td></td></tr>`).join("")}</table>`);

  const head = style({
    left: `${meta.project.title}${meta.project.number ? ` · ${meta.project.number}` : ""}${meta.project.revision ? ` · rev. ${meta.project.revision}` : ""}`,
    right: `${toolLine} · EN 1995-1-1`,
    footer: `Input ${hash12} · generated ${meta.generated}`,
  });
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${esc(meta.project.title)}: timber truss calculations</title>
<meta name="viewport" content="width=device-width, initial-scale=1"><style>${head}</style></head>
<body>${title}${summary}${basis}${materials}${geometry}${loads}${analysis}${memberSheet}${jointSheet}${sls}${assumptions}${trace}</body></html>`;
}

// What only the engineer can decide or confirm, gathered from the design
function approvalItems(design: TrussDesign, model: TrussModel, meta: ReportMeta): string[] {
  const t = model.truss;
  return [
    `The nationally determined parameters on sheet 3 (${t.basis.name}; ${t.actions.name}) suit the project's country, and the consequence class.`,
    "The characteristic loads, their load-duration classes and ψ factors, and that self-weight is in the permanent loads.",
    `Service class ${t.serviceClass}.`,
    "The effective lengths and the out-of-plane restraints on sheet 5, and that whatever gives those restraints is designed (bracing is outside this tool).",
    "The bearing lengths and the supports' own capacity.",
    "The joint layouts: plates, fastener positions, end and edge distances on the drawings match sheet 9.",
    "The rigid-plate model of each gusset (its moment shared between the fastener groups by their polar moments), the joint moments on the members that the centric analysis leaves out, and any end moment of a continuous chord at a splice.",
    `The joints not specified (${model.points.length - t.joints.length} points): their design, and their slip, which the deflection on sheet 10 leaves out.`,
    "The steel plates, to EN 1993, where steel gussets are used.",
    `The deflection limits L/${t.basis.deflection.inst} and L/${t.basis.deflection.netFin}, chosen from the ranges of Table 7.2.`,
    "The engineering choices in the checks: nef of bolts interpolated to n at 90° (8.5.1.1(4)); splitting from the members' shears either side (8.1.4); lateral torsional buckling by eq. (6.32); kdef of a steel-to-timber joint taken as the timber's.",
    ...(meta.assumptions?.length ? [`The ${meta.assumptions.length} project assumptions at the top of this sheet.`] : []),
    ...(meta.tool.commit ? [] : ["The tool was not added from the registry; add an approved version with add-tool and regenerate the report before it is relied on."]),
    ...(design.utilization > 1 ? [`The failing items on sheet 2, ${design.governing} first, are redesigned and the report is regenerated.`] : []),
  ];
}
