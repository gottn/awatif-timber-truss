// The design of a whole truss: every member and specified joint in every ULS
// combination, with kmod from the combination's shortest load duration; the
// bearings at the supports; and the deflections. The caller runs the analysis.
import type { Check } from "../check";
import type { Combination } from "../combinations";
import { kmodSolid } from "../factors";
import { type JointDesign, checkJoint } from "../joints/joint";
import { bearing } from "../member/checks";
import { checkMember, stationsOf } from "../member/design";
import { memberOf } from "../member/template";
import { endForce, jointInput, lineForces, lineLength, nodeOf, paramsOf } from "./forces";
import type { Analyze, TrussModel } from "./model";
import { serviceability } from "./sls";

export type MemberResult = { name: string; lines: number[]; checks: Check[]; utilization: number; governing: string };
export type JointResult = { name: string; point: number; combination: string; design: JointDesign; checks: Check[]; utilization: number };
export type TrussDesign = {
  combinations: (Combination & { kmod: number })[];
  members: MemberResult[];
  joints: JointResult[];
  bearings: Check[];
  sls: Check[];
  utilization: number;
  governing: string;
  notes: string[];
};

const ratio = (c: Check) => c.utilization / c.limit;
function keep(map: Map<string, Check>, check: Check) {
  const key = `${check.id}`;
  if (!map.has(key) || ratio(check) > ratio(map.get(key)!)) map.set(key, check);
}
const worstOf = (checks: Check[]) => checks.reduce<Check | undefined>((a, c) => (!a || ratio(c) > ratio(a) ? c : a), undefined);

export async function designTruss(model: TrussModel, analyze: Analyze): Promise<TrussDesign> {
  const t = model.truss;
  const uls = t.combinations.filter((c) => c.limitState === "ULS");
  const members = new Map(t.members.map((m) => [m.name, new Map<string, Check>()]));
  const joints = new Map(t.joints.map((j) => [j.name, { checks: new Map<string, Check>(), best: undefined as JointResult | undefined }]));
  const bearings = new Map<string, Check>();
  const notes = new Set<string>();
  const endMoments = new Map<string, number>(); // "joint|line" → the largest end moment, kNm

  for (const c of uls) {
    const a = await analyze(c.name);
    const kmod = kmodSolid(t.serviceClass, c.duration);
    for (const m of t.members)
      for (const line of m.lines) {
        const member = memberOf({ ...paramsOf(model, line), loadDuration: c.duration, basis: t.basis }, lineLength(model, line));
        for (const check of checkMember(member, stationsOf(lineForces(a, line), lineLength(model, line))))
          keep(members.get(m.name)!, { ...check, at: `line ${line}, ${check.at}`, combination: c.name });
      }
    for (const j of t.joints) {
      const design = checkJoint(jointInput(model, a, j), { kmod, gammaM: t.basis.gammaM, trussLength: t.span });
      const entry = joints.get(j.name)!;
      for (const check of design.checks) keep(entry.checks, { ...check, combination: c.name });
      const u = Math.max(...design.checks.map(ratio));
      if (!entry.best || u > entry.best.utilization) entry.best = { name: j.name, point: j.point, combination: c.name, design, checks: [], utilization: u };
      for (const g of j.groups.filter((g) => !g.balance))
        for (const line of g.lines) {
          const key = `${j.name}|${line}`;
          endMoments.set(key, Math.max(endMoments.get(key) ?? 0, Math.abs(endForce(a, model, line, j.point).moment)));
        }
    }
    for (const b of t.bearings) {
      const Fz = a.reactions[nodeOf(a, b.point)][2];
      if (Fz <= 0) continue;
      const member = memberOf({ ...paramsOf(model, b.line), loadDuration: c.duration, basis: t.basis }, lineLength(model, b.line));
      keep(bearings, { ...bearing(Fz, member, { length: b.length, ends: b.ends, support: b.support, l1: b.l1 }), id: b.name, at: b.name, combination: c.name });
    }
  }

  for (const [key, M] of endMoments) {
    const [joint, line] = key.split("|");
    if (M > 1e-3) notes.add(`${joint}: the analysis gives line ${line} an end moment of up to ${M.toFixed(3)} kNm at the joint, which the joint checks leave out.`);
  }
  const sls = await serviceability(model, analyze);
  sls.notes.forEach((n) => notes.add(n));
  const memberResults = t.members.map((m): MemberResult => {
    const checks = [...members.get(m.name)!.values()];
    const w = worstOf(checks);
    return { name: m.name, lines: m.lines, checks, utilization: w ? ratio(w) : 0, governing: w?.id ?? "" };
  });
  const jointResults = t.joints.map((j): JointResult => {
    const entry = joints.get(j.name)!;
    entry.best!.design.notes.forEach((n) => notes.add(`${j.name} (${entry.best!.combination}): ${n}`));
    return { ...entry.best!, checks: [...entry.checks.values()], utilization: Math.max(...[...entry.checks.values()].map(ratio)) };
  });
  const all: [string, number][] = [
    ...memberResults.map((m): [string, number] => [`${m.name}: ${m.governing}`, m.utilization]),
    ...jointResults.map((j): [string, number] => [`${j.name}`, j.utilization]),
    ...[...bearings.values()].map((b): [string, number] => [b.id, ratio(b)]),
    ...sls.checks.map((s): [string, number] => [`${s.id} at ${s.at}`, ratio(s)]),
  ];
  const [governing, utilization] = all.reduce((a, x) => (x[1] > a[1] ? x : a), ["", 0]);
  return {
    combinations: t.combinations.map((c) => ({ ...c, kmod: kmodSolid(t.serviceClass, c.duration) })),
    members: memberResults,
    joints: jointResults,
    bearings: [...bearings.values()],
    sls: sls.checks,
    utilization,
    governing,
    notes: [...notes],
  };
}
