// EN 1995-1-1 checks of a gusset joint: two plywood plates nailed from each side,
// or two steel plates bolted through. Forces in kN, lengths in mm.
import { type Check, type Value, fmt, v } from "../check";
import { kmodSolid } from "../factors";
import type { Timber } from "../member/materials";
import {
  boltMinimums, fh0Bolt, fhAngle, fhNailPlywood, fhNailTimber, k90Softwood, nailMinimums,
  nefBolts, nefNails, singleShear, steelOuterPlates, withdrawalSmoothNail, yieldMomentBolt, yieldMomentNail,
} from "./fasteners";
import { type FastenerForce, type PlateGroup, type Vec, axisOf, plateForces } from "./plate";

export type JointMember = { b: number; h: number; timber: Timber }; // b across the plates, h in their plane
export type JointGroup = PlateGroup & {
  name: string; // the member, e.g. "top chord 1-2"
  member: JointMember;
  ends?: boolean; // the member ends inside the plate (default); false for a chord running through
  shears?: [number, number]; // kN, the member's design shears either side of the joint (8.1.4)
  plateEdge?: number; // mm, from the group's fasteners to the nearest plate edge (plywood, 8.3.1.3(2))
};
export type Plywood = { name: string; t: number; rhok: number; ft0k: number; fc0k: number; height?: number; source: string };
export type Nail = { d: number; length: number; fu: number; head: number }; // smooth round nail, not predrilled
export type Bolt = { d: number; fu: number };
export type JointInput =
  | { name: string; kind: "nailed-plywood"; plywood: Plywood; nail: Nail; groups: JointGroup[] }
  | { name: string; kind: "bolted-steel"; plate: { t: number }; bolt: Bolt; groups: JointGroup[] };
export type JointContext = { kmod: number; gammaM: { connection: number; plywood: number }; trussLength: number }; // length in m

export type FastenerResult = FastenerForce & { perPlane: number; capacity: number; utilization: number }; // kN
export type GroupResult = { name: string; centroid: Vec; polar: number; force: Vec; moment: number; fasteners: FastenerResult[] };
export type JointDesign = { name: string; moment: number; groups: GroupResult[]; checks: Check[]; notes: string[] };

const PLANES = 2; // nails from both plates, each in single shear; bolts in double shear
const TINY = 1e-9;

// Rows of fasteners along the grain: the fasteners sharing a local y
function rowsOf(fasteners: Vec[]) {
  const rows = new Map<number, number[]>();
  fasteners.forEach(([x, y]) => rows.set(Math.round(y * 10) / 10, [...(rows.get(Math.round(y * 10) / 10) ?? []), x]));
  return [...rows.entries()].map(([y, xs]) => {
    const sorted = [...xs].sort((a, b) => a - b);
    const a1 = sorted.slice(1).reduce((m, x, i) => Math.min(m, x - sorted[i]), Infinity);
    return { y, n: xs.length, a1 };
  });
}

// Capacity per shear plane of one nail (N), with the values the report prints
function nailCapacity(j: Extract<JointInput, { kind: "nailed-plywood" }>, g: JointGroup, kmod: number, gammaM: number) {
  const { d, length, fu, head } = j.nail;
  const t1 = j.plywood.t;
  const t2 = length - t1; // pointside penetration
  const My = yieldMomentNail(fu, d);
  const fh1 = fhNailPlywood(j.plywood.rhok, d);
  const fh2 = fhNailTimber(g.member.timber.rhok, d);
  const w = withdrawalSmoothNail({ d, head, tpen: t2, rhoPoint: g.member.timber.rhok, rhoHead: j.plywood.rhok });
  const s = singleShear({ fh1, fh2, t1, t2, d, My, Fax: w.Fax, ropeCap: 0.15 });
  const FvRd = (kmod * s.FvRk) / gammaM;
  const values: Value[] = [
    v("d", d, "mm", "input"), v("l", length, "mm", "input"), v("fu,k", fu, "N/mm²", "input"),
    v("My,Rk", My, "Nmm", "eq. (8.14)"), v("t1", t1, "mm", "plywood"), v("t2", t2, "mm", "l − t1"),
    v("ρk,1", j.plywood.rhok, "kg/m³", j.plywood.source), v("ρk,2", g.member.timber.rhok, "kg/m³", g.member.timber.source),
    v("fh,1,k", fh1, "N/mm²", "eq. (8.20)"), v("fh,2,k", fh2, "N/mm²", "eq. (8.15)"), v("β", s.beta, "", "eq. (8.8)"),
    v("tpen / (4d) − 2", w.factor, "", "8.3.2(7)"), v("fax,k", w.faxk, "N/mm²", "eq. (8.25) with 8.3.2(7)"),
    v("fhead,k", w.fheadk, "N/mm²", "eq. (8.26)"), v("dh", head, "mm", "input"), v("Fax,Rk", w.Fax, "N", "eq. (8.23)"),
    ...Object.entries(s.modes).map(([m, value]) => v(`Fv,Rk (${m})`, value, "N", "eq. (8.6), rope effect ≤ 15 %")),
    v("Fv,Rk", s.FvRk, "N", `mode (${s.mode})`), v("kmod", kmod, "", "Table 3.1"), v("γM", gammaM, "", "Table 2.3"),
    v("Fv,Rd", FvRd, "N", "kmod Fv,Rk / γM"),
  ];
  return { FvRd, values, t2 };
}

// Capacity per shear plane of one bolt (N) at an angle to the grain
function boltCapacity(j: Extract<JointInput, { kind: "bolted-steel" }>, g: JointGroup, alpha: number, kmod: number, gammaM: number) {
  const { d, fu } = j.bolt;
  const My = yieldMomentBolt(fu, d);
  const fh0 = fh0Bolt(g.member.timber.rhok, d);
  const k90 = k90Softwood(d);
  const fh = fhAngle(fh0, k90, alpha);
  const s = steelOuterPlates({ fh2: fh, t2: g.member.b, d, My, Fax: 0, ropeCap: 0.25, t: j.plate.t });
  const FvRd = (kmod * s.FvRk) / gammaM;
  const values: Value[] = [
    v("d", d, "mm", "input"), v("fu,k", fu, "N/mm²", "input"), v("My,Rk", My, "Nmm", "eq. (8.30)"),
    v("ρk", g.member.timber.rhok, "kg/m³", g.member.timber.source), v("fh,0,k", fh0, "N/mm²", "eq. (8.32)"),
    v("k90", k90, "", "eq. (8.33)"), v("α", alpha, "°", "plate forces"), v("fh,α,k", fh, "N/mm²", "eq. (8.31)"),
    v("t", j.plate.t, "mm", "steel plate"), v("t2", g.member.b, "mm", "member"),
    ...Object.entries(s.modes).map(([m, value]) => v(`Fv,Rk (${m})`, value, "N", m < "l" ? "eq. (8.12)" : "eq. (8.13)")),
    v("(t − 0.5d) / 0.5d", s.weight, "", "8.2.3(1): thin 0, thick 1"), v("Fv,Rk", s.FvRk, "N", s.mode === "interpolated" ? "interpolated" : `mode (${s.mode})`),
    v("kmod", kmod, "", "Table 3.1"), v("γM", gammaM, "", "Table 2.3"), v("Fv,Rd", FvRd, "N", "kmod Fv,Rk / γM"),
  ];
  return { FvRd, values };
}

export function checkJoint(joint: JointInput, c: JointContext): JointDesign {
  const plate = plateForces(joint.groups);
  const checks: Check[] = [];
  const notes: string[] = [];
  const gammaM = c.gammaM.connection;

  const groups = joint.groups.map((g, gi): GroupResult => {
    const forces = plate.groups[gi];
    const rows = rowsOf(g.fasteners);
    const rowOf = (local: Vec) => rows.find((r) => r.y === Math.round(local[1] * 10) / 10)!;
    const nails = joint.kind === "nailed-plywood" ? nailCapacity(joint, g, c.kmod, gammaM) : undefined;
    const d = joint.kind === "nailed-plywood" ? joint.nail.d : joint.bolt.d;

    const results = forces.fasteners.map((f): FastenerResult => {
      const perPlane = f.magnitude / PLANES;
      if (nails) return { ...f, perPlane, capacity: nails.FvRd / 1e3, utilization: (perPlane * 1e3) / nails.FvRd };
      const row = rowOf(f.local);
      const nef = nefBolts(row.n, row.a1, d);
      const kef = (nef + ((row.n - nef) * f.alpha) / 90) / row.n; // 8.5.1.1(4): n_ef at 0°, n at 90°
      const cap = boltCapacity(joint as Extract<JointInput, { kind: "bolted-steel" }>, g, f.alpha, c.kmod, gammaM).FvRd * kef;
      return { ...f, perPlane, capacity: cap / 1e3, utilization: (perPlane * 1e3) / cap };
    });

    // the governing fastener, with its capacity written out
    const worst = results.reduce((a, r) => (r.utilization > a.utilization ? r : a));
    const where = `${g.name}, fastener at (${fmt(worst.local[0])}, ${fmt(worst.local[1])}) mm`;
    if (nails) {
      checks.push({
        id: `fasteners ${g.name}`, clause: "8.2.2, eq. (8.6); 8.3.1", title: `Nails in ${g.name}`,
        formula: "Fd per nail ≤ Fv,Rd",
        substituted: `${fmt(worst.perPlane * 1e3)} / ${fmt(nails.FvRd)} = ${fmt(worst.utilization)}`,
        values: [...nails.values, v("Fi", worst.magnitude, "kN", "plate forces"), v("Fd per nail", worst.perPlane * 1e3, "N", "Fi / 2 plates")],
        utilization: worst.utilization, limit: 1, at: where,
      });
    } else {
      const row = rowOf(worst.local);
      const nef = nefBolts(row.n, row.a1, d);
      const kef = (nef + ((row.n - nef) * worst.alpha) / 90) / row.n;
      const cap = boltCapacity(joint as Extract<JointInput, { kind: "bolted-steel" }>, g, worst.alpha, c.kmod, gammaM);
      checks.push({
        id: `fasteners ${g.name}`, clause: "8.2.3, eqs (8.12)/(8.13); 8.5.1", title: `Bolts in ${g.name}`,
        formula: "Fi / 2 ≤ (nef,α / n) Fv,Rd(α)",
        substituted: `${fmt(worst.perPlane * 1e3)} / (${fmt(kef)} · ${fmt(cap.FvRd)}) = ${fmt(worst.utilization)}`,
        values: [...cap.values, v("n", row.n, "", "bolts in the row"), v("a1", row.a1, "mm", "layout"),
          v("nef", nef, "", "eq. (8.34)"), v("nef,α / n", kef, "", "8.5.1.1(4), linear to n at 90°"),
          v("Fi", worst.magnitude, "kN", "plate forces"), v("Fi / 2", worst.perPlane * 1e3, "N", "per shear plane")],
        utilization: worst.utilization, limit: 1, at: where,
      });
    }

    if (nails) {
      // 8.1.2(5) with 8.3.1.1(8): the force along a row against the row's effective capacity
      const row = rows.reduce((a, r) => (nefNails(r.n, r.a1, d) / r.n < nefNails(a.n, a.a1, d) / a.n ? r : a));
      const nef = nefNails(row.n, row.a1, d);
      if (nef < row.n - TINY) {
        const along = Math.max(...results.filter((r) => rowOf(r.local) === row).map((r) => r.parallel / PLANES));
        const u = (along * 1e3) / ((nef / row.n) * nails.FvRd);
        checks.push({
          id: `row ${g.name}`, clause: "8.1.2(5), 8.3.1.1(8), eq. (8.17)", title: `Nails along the grain in ${g.name}`,
          formula: "Fd,∥ per nail ≤ (nef / n) Fv,Rd", substituted: `${fmt(along * 1e3)} / (${fmt(nef / row.n)} · ${fmt(nails.FvRd)}) = ${fmt(u)}`,
          values: [v("n", row.n, "", "nails in the row"), v("a1", row.a1, "mm", "layout"), v("nef", nef, "", "eq. (8.17), Table 8.1")],
          utilization: u, limit: 1,
        });
      }
      // smooth nails: pointside penetration at least 8d (8.3.1.2(1)); nails overlapping in the member need t − t2 > 4d (8.3.1.1(7))
      const overlap = 2 * nails.t2 > g.member.b;
      const need = Math.max((8 * d) / nails.t2, overlap ? (4 * d) / (g.member.b - nails.t2) : 0);
      checks.push({
        id: `penetration ${g.name}`, clause: overlap ? "8.3.1.2(1), 8.3.1.1(7)" : "8.3.1.2(1)", title: `Nail penetration in ${g.name}`,
        formula: overlap ? "t2 ≥ 8d;  t − t2 > 4d" : "t2 ≥ 8d",
        substituted: overlap
          ? `8 · ${fmt(d)} / ${fmt(nails.t2)} = ${fmt((8 * d) / nails.t2)};  4 · ${fmt(d)} / (${fmt(g.member.b)} − ${fmt(nails.t2)}) = ${fmt((4 * d) / (g.member.b - nails.t2))}`
          : `8 · ${fmt(d)} / ${fmt(nails.t2)} = ${fmt(need)}`,
        values: [v("t2", nails.t2, "mm", "pointside penetration"), v("t", g.member.b, "mm", "member")],
        utilization: need, limit: 1,
      });
    }

    checks.push(spacing(joint, g, forces.force, rows));
    const split = splitting(g, forces.force, c, gammaM);
    if (split) checks.push(split);
    if (Math.abs(forces.moment) > 1e-6)
      notes.push(`The joint puts a moment of ${fmt(Math.abs(forces.moment) / 1e3)} kNm on ${g.name}; the member checks use the centric analysis and leave it out.`);

    return { name: g.name, centroid: forces.centroid, polar: forces.polar, force: forces.force, moment: forces.moment, fasteners: results };
  });

  checks.push(jointForce(joint, c));
  if (joint.kind === "nailed-plywood") {
    const p = plywoodPlate(joint, groups, c);
    if (typeof p === "string") notes.push(p);
    else checks.push(p);
  } else notes.push("The steel plates are not checked: bearing, net section and buckling are EN 1993 checks.");
  return { name: joint.name, moment: plate.moment, groups, checks, notes };
}

// Table 8.2 (nails, spacings ×0.85 for plywood, 8.3.1.3(1)) or Table 8.4 (bolts). Loaded or
// unloaded ends and edges follow the group's force on the timber.
// shortcut: classified by the group's resultant, not each fastener; refine if a joint's fastener forces swing widely.
function spacing(joint: JointInput, g: JointGroup, force: Vec, rows: ReturnType<typeof rowsOf>): Check {
  const axis = axisOf(g.angle);
  const onTimber: Vec = [-force[0], -force[1]];
  const size = Math.hypot(...onTimber) || 1;
  const along = (onTimber[0] * axis[0] + onTimber[1] * axis[1]) / size; // + into the member
  const across = (-onTimber[0] * axis[1] + onTimber[1] * axis[0]) / size; // + towards local +y
  const alpha = (Math.acos(Math.min(1, Math.abs(along))) * 180) / Math.PI;
  const alphaEnd = (Math.acos(Math.max(-1, Math.min(1, -along))) * 180) / Math.PI; // to the end, at x = 0
  const nailed = joint.kind === "nailed-plywood";
  const d = nailed ? joint.nail.d : joint.bolt.d;
  const min = nailed ? nailMinimums(d, g.member.timber.rhok, alpha) : boltMinimums(d, alpha, alphaEnd);
  const panel = nailed ? 0.85 : 1;
  const ys = g.fasteners.map((f) => f[1]);
  const half = g.member.h / 2;
  const gaps = [...new Set(rows.map((r) => r.y))].sort((a, b) => a - b);
  const a2 = gaps.slice(1).reduce((m, y, i) => Math.min(m, y - gaps[i]), Infinity);
  const loadedEnd = along < 0;
  const items: [string, number, number, string][] = [
    ["a1", Math.min(...rows.map((r) => r.a1)), panel * min.a1, "spacing along the grain"],
    ["a2", a2, panel * min.a2, "spacing across the grain"],
    ...(g.ends === false ? [] : [[loadedEnd ? "a3,t" : "a3,c", Math.min(...g.fasteners.map((f) => f[0])), loadedEnd ? min.a3t : min.a3c, loadedEnd ? "loaded end" : "unloaded end"] as [string, number, number, string]]),
    [across > 0 ? "a4,t" : "a4,c", half - Math.max(...ys), across > 0 ? min.a4t : min.a4c, "edge on +y"],
    [across < 0 ? "a4,t" : "a4,c", half + Math.min(...ys), across < 0 ? min.a4t : min.a4c, "edge on −y"],
    ...(nailed && g.plateEdge !== undefined ? [["plate edge", g.plateEdge, 7 * d, "8.3.1.3(2), (3 + 4 sin α)d at its largest"] as [string, number, number, string]] : []),
  ];
  const finite = items.filter(([, provided]) => Number.isFinite(provided));
  const u = Math.max(...finite.map(([, provided, required]) => required / provided));
  return {
    id: `spacing ${g.name}`, clause: nailed ? "8.3.1.2, Table 8.2; 8.3.1.3" : "8.5.1.1, Table 8.4",
    title: `Spacings and distances in ${g.name}`,
    formula: "provided ≥ required",
    substituted: finite.map(([s, p, r]) => `${s} ${fmt(p)} ≥ ${fmt(r)}`).join(";  "),
    values: [v("α", alpha, "°", "group force to grain"), ...finite.flatMap(([s, p, r, note]) => [v(`${s} provided`, p, "mm", note), v(`${s} required`, r, "mm")])],
    utilization: u, limit: 1,
  };
}

// 8.1.4, eqs (8.2)-(8.4): splitting where the force on the timber pulls across the grain
function splitting(g: JointGroup, force: Vec, c: JointContext, gammaM: number): Check | undefined {
  const axis = axisOf(g.angle);
  const across = force[0] * axis[1] - force[1] * axis[0]; // the timber's share across the grain, + towards +y
  if (Math.abs(across) < TINY) return;
  const ys = g.fasteners.map((f) => f[1]);
  const half = g.member.h / 2;
  const he = across > 0 ? half - Math.min(...ys) : half + Math.max(...ys);
  if (he >= g.member.h) return;
  const F90Rk = 14 * g.member.b * Math.sqrt(he / (1 - he / g.member.h)); // N, w = 1
  const F90Rd = (c.kmod * F90Rk) / gammaM;
  const FvEd = g.shears ? Math.max(...g.shears.map(Math.abs)) : Math.abs(across); // kN
  const u = (FvEd * 1e3) / F90Rd;
  return {
    id: `splitting ${g.name}`, clause: "8.1.4, eqs (8.2)-(8.4)", title: `Splitting of ${g.name}`,
    formula: "Fv,Ed ≤ F90,Rd;  F90,Rk = 14 b w √(he / (1 − he / h))",
    substituted: `14 · ${fmt(g.member.b)} · √(${fmt(he)} / (1 − ${fmt(he)} / ${fmt(g.member.h)})) = ${fmt(F90Rk)} N;  ${fmt(FvEd * 1e3)} / ${fmt(F90Rd)} = ${fmt(u)}`,
    values: [
      v("F·sin α", Math.abs(across), "kN", "force across the grain"),
      v("Fv,Ed", FvEd, "kN", g.shears ? "eq. (8.3), the member's shears either side" : "the whole force across the grain, which is conservative"),
      v("he", he, "mm", "loaded edge to the farthest fastener"), v("h", g.member.h, "mm"), v("b", g.member.b, "mm"),
      v("w", 1, "", "eq. (8.5), not punched metal plates"), v("F90,Rk", F90Rk, "N", "eq. (8.4)"),
      v("kmod", c.kmod, "", "Table 3.1"), v("γM", gammaM, "", "Table 2.3"), v("F90,Rd", F90Rd, "N"),
    ],
    utilization: u, limit: 1,
  };
}

// 9.2.1(8), eq. (9.18): every joint takes Fr,d = 1.0 + 0.1 L kN in any direction in the truss plane,
// short-term on timber in service class 2. Checked on each group, direction swept in 5° steps.
function jointForce(joint: JointInput, c: JointContext): Check {
  const Frd = 1 + 0.1 * c.trussLength;
  const kmod = kmodSolid(2, "short-term");
  let worst = { u: 0, group: "", alpha: 0, capacity: 0 };
  for (const g of joint.groups) {
    const rows = rowsOf(g.fasteners);
    const perPlane = (Frd * 1e3) / g.fasteners.length / PLANES;
    for (let alpha = 0; alpha <= 90; alpha += 5) {
      const capacity =
        joint.kind === "nailed-plywood"
          ? nailCapacity(joint, g, kmod, c.gammaM.connection).FvRd
          : boltCapacity(joint, g, alpha, kmod, c.gammaM.connection).FvRd *
            Math.min(...rows.map((r) => { const nef = nefBolts(r.n, r.a1, joint.bolt.d); return (nef + ((r.n - nef) * alpha) / 90) / r.n; }));
      if (perPlane / capacity > worst.u) worst = { u: perPlane / capacity, group: g.name, alpha, capacity };
    }
  }
  return {
    id: "9.2.1(8)", clause: "9.2.1(8), eq. (9.18)", title: "Joint force in any direction",
    formula: "Fr,d = 1.0 + 0.1 L;  Fr,d / (2 n) ≤ Fv,Rd",
    substituted: `1.0 + 0.1 · ${fmt(c.trussLength)} = ${fmt(Frd)} kN;  ${fmt((Frd * 1e3) / PLANES)} / n / ${fmt(worst.capacity)} = ${fmt(worst.u)}`,
    values: [v("L", c.trussLength, "m", "truss length"), v("Fr,d", Frd, "kN", "eq. (9.18)"), v("kmod", kmod, "", "short-term, service class 2"),
      v("α", worst.alpha, "°", `worst direction, ${worst.group}`), v("Fv,Rd", worst.capacity, "N", "per shear plane")],
    utilization: worst.u, limit: 1, at: worst.group,
  };
}

// The plywood plates of a splice (two groups on one line), gross section at the
// joint point: the axial force and the moment of one side's forces there, against
// the axial strength at the plate's edge. Other gussets' critical sections are
// not checked; the report says so.
function plywoodPlate(joint: Extract<JointInput, { kind: "nailed-plywood" }>, groups: GroupResult[], c: JointContext): Check | string {
  const p = joint.plywood;
  const [a, b] = joint.groups;
  const collinear = joint.groups.length === 2 && Math.abs(Math.abs(((a.angle - b.angle + 540) % 360) - 180) - 180) < 1;
  if (!collinear || !p.height)
    return `The plywood plates of ${joint.name} are not checked: ${!p.height ? "no plate height was given" : "only a splice's plates are, and this gusset's critical section is outside this tool"}.`;
  const gi = joint.groups.findIndex((g) => g.force);
  const g = joint.groups[gi];
  const r = groups[gi];
  const axis = axisOf(g.angle);
  const [fx, fz] = r.force;
  const N = fx * axis[0] + fz * axis[1]; // + when the member pulls on the plate
  const arm: Vec = [r.centroid[0] - g.origin[0], r.centroid[1] - g.origin[1]];
  const M = Math.abs(r.moment + arm[0] * fz - arm[1] * fx); // kN·mm about the joint point
  const A = 2 * p.t * p.height;
  const W = (2 * p.t * p.height ** 2) / 6;
  const sigma = (Math.abs(N) * 1e3) / A + (M * 1e3) / W;
  const tension = N > 0;
  const fk = tension ? p.ft0k : p.fc0k;
  const fd = (c.kmod * fk) / c.gammaM.plywood;
  const u = sigma / fd;
  const s = tension ? "t" : "c";
  return {
    id: "plates", clause: "2.4.1, eq. (2.14); EN 636 class values", title: `Plywood plates in ${tension ? "tension" : "compression"}`,
    formula: `σ = N / (2 t h) + M / (2 t h² / 6);  σ / f${s},0,d ≤ 1`,
    substituted: `${fmt(Math.abs(N) * 1e3)} / ${fmt(A)} + ${fmt(M * 1e3)} / ${fmt(W)} = ${fmt(sigma)};  ${fmt(sigma)} / ${fmt(fd)} = ${fmt(u)}`,
    values: [v("N", Math.abs(N), "kN", "plate forces"), v("M", M / 1e3, "kNm", "about the joint point"), v("t", p.t, "mm", p.name),
      v("h", p.height, "mm", "plate depth at the joint"), v(`f${s},0,k`, fk, "N/mm²", p.source), v("kmod", c.kmod, "", "Table 3.1, plywood"),
      v("γM", c.gammaM.plywood, "", "Table 2.3"), v(`f${s},0,d`, fd, "N/mm²", "eq. (2.14)")],
    utilization: u, limit: 1,
  };
}
