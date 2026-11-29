// Serviceability: truss deflection from the members (the analysis, mean stiffness)
// and from slip in the specified joints, by virtual work with a unit load at the
// point (EN 1995-1-1 2.2.3, 7.1, 7.2).
import type { Check } from "../check";
import { fmt, v } from "../check";
import { psiOf } from "../combinations";
import { kdefPlywood, kdefSolid } from "../factors";
import { type GroupForces, plateForces } from "../joints/plate";
import { jointInput, nodeOf, paramsOf } from "./forces";
import type { Analyze, JointSpec, TrussModel } from "./model";
import { timber } from "../member/materials";

const PLANES = 2;

// Table 7.1 per shear plane per fastener, N/mm, with 7.1(2) and 7.1(3)
export function slipModulus(j: JointSpec, rhomean: number) {
  if (j.kind === "nailed-plywood") return (Math.sqrt(rhomean * j.plywood.rhomean) ** 1.5 * j.nail.d ** 0.8) / 30;
  return (2 * rhomean ** 1.5 * j.bolt.d) / 23;
}

// 2.3.2.2(3)/(4): kdef of a connection; steel does not creep, so a bolted steel
// gusset takes the timber's own kdef
export const kdefJoint = (j: JointSpec, serviceClass: 1 | 2 | 3) =>
  j.kind === "nailed-plywood" ? 2 * Math.sqrt(kdefSolid(serviceClass) * kdefPlywood(serviceClass)) : kdefSolid(serviceClass);

// Virtual work: Σ f · f_unit / k over every fastener, in mm for f in kN and k in N/mm
export function slip(caseForces: GroupForces[], unitForces: GroupForces[], stiffness: number[]) {
  return caseForces.reduce((sum, g, gi) =>
    sum + g.fasteners.reduce((s, f, fi) => {
      const u = unitForces[gi].fasteners[fi].force;
      return s + ((f.force[0] * u[0] + f.force[1] * u[1]) * 1e3) / stiffness[gi];
    }, 0), 0);
}

// Bolt hole clearance taken up once: each group moves c along the force the
// permanent load puts on it, a rigid-body slip of the plate against the member
export function clearance(permanent: GroupForces[], unitForces: GroupForces[], c: number) {
  return permanent.reduce((sum, g, gi) => {
    const size = Math.hypot(g.force[0], g.force[1]);
    if (size < 1e-9) return sum;
    const u = unitForces[gi].force;
    return sum + (c * (g.force[0] * u[0] + g.force[1] * u[1])) / size;
  }, 0);
}

export async function serviceability(model: TrussModel, analyze: Analyze): Promise<{ checks: Check[]; notes: string[] }> {
  const t = model.truss;
  const kdef = kdefSolid(t.serviceClass);
  const runs = new Map<string, Awaited<ReturnType<Analyze>>>();
  for (const name of [...t.cases.map((c) => c.name), ...t.deflection.map((p) => `unit ${p}`)]) runs.set(name, await analyze(name));
  const plates = (j: JointSpec, load: string) => plateForces(jointInput(model, runs.get(load)!, j).groups).groups;
  const stiffness = (j: JointSpec) =>
    j.groups.map((g) => PLANES * slipModulus(j, timber(paramsOf(model, g.lines[0]).material).rhomean)); // two shear planes a fastener position

  const worst = new Map<string, Check>();
  for (const point of t.deflection) {
    const unit = `unit ${point}`;
    // per load case: the members' deflection and each joint's slip, in mm, downward positive
    const parts = t.cases.map((c) => {
      const a = runs.get(c.name)!;
      const rigid = -a.displacements[nodeOf(a, point) * 3 + 2] * 1e3;
      const joints = t.joints.map((j) => ({ joint: j, slip: slip(plates(j, c.name), plates(j, unit), stiffness(j)) }));
      return { c, rigid, joints };
    });
    const permanent = t.cases.find((c) => c.action === "permanent");
    const taken = permanent
      ? t.joints.reduce((s, j) => s + (j.kind === "bolted-steel" ? clearance(plates(j, permanent.name), plates(j, unit), j.bolt.clearance ?? 1) : 0), 0)
      : 0;
    const variables = parts.filter((p) => p.c.action !== "permanent");
    for (const lead of variables.length ? variables : [undefined]) {
      // 2.2.3(2): the characteristic combination; 2.2.3(5), eqs (2.2)-(2.5): the final deflection
      const inst = (p: (typeof parts)[number]) => p.c.action === "permanent" || p === lead ? 1 : psiOf(p.c)[0];
      const creep = (p: (typeof parts)[number], k: number) =>
        p.c.action === "permanent" ? 1 + k : p === lead ? 1 + psiOf(p.c)[2] * k : psiOf(p.c)[0] + psiOf(p.c)[2] * k;
      const slipOf = (p: (typeof parts)[number]) => p.joints.reduce((s, j) => s + j.slip, 0);
      const wInst = parts.reduce((s, p) => s + inst(p) * (p.rigid + slipOf(p)), 0) + taken;
      const wFin = parts.reduce((s, p) => s + creep(p, kdef) * p.rigid + p.joints.reduce((sj, j) => sj + creep(p, kdefJoint(j.joint, t.serviceClass)) * j.slip, 0), 0) + taken;
      const combination = `SLS ${parts.map((p) => `${fmt(inst(p))} ${p.c.name}`).join(" + ")}`;
      const values = [
        v("L", t.span * 1e3, "mm", "span"),
        ...parts.flatMap((p) => [
          v(`w,${p.c.name} members`, p.rigid, "mm", "analysis, mean stiffness"),
          ...p.joints.map((j) => v(`w,${p.c.name} slip ${j.joint.name}`, j.slip, "mm", "Kser, Table 7.1; virtual work")),
        ]),
        ...(taken ? [v("w clearance", taken, "mm", "Table 7.1 note a: added separately")] : []),
        v("kdef members", kdef, "", "Table 3.2"),
        ...t.joints.map((j) => v(`kdef ${j.name}`, kdefJoint(j, t.serviceClass), "", j.kind === "nailed-plywood" ? "2.3.2.2(4), eq. (2.13)" : "2.3.2.2, timber's own")),
      ];
      const checks: Check[] = [
        {
          id: "w,inst", clause: "2.2.3(2), 7.2, Table 7.2", title: `Instantaneous deflection at point ${point}`,
          formula: `winst ≤ L / ${t.basis.deflection.inst}`,
          substituted: `${fmt(wInst)} / (${fmt(t.span * 1e3)} / ${t.basis.deflection.inst}) = ${fmt(wInst / ((t.span * 1e3) / t.basis.deflection.inst))}`,
          values: [...values, v("winst", wInst, "mm")], utilization: wInst / ((t.span * 1e3) / t.basis.deflection.inst), limit: 1, combination, at: `point ${point}`,
        },
        {
          id: "w,net,fin", clause: "2.2.3(5), eqs (2.2)-(2.5), 7.2, Table 7.2", title: `Final deflection at point ${point}, no precamber`,
          formula: `wnet,fin = wfin ≤ L / ${t.basis.deflection.netFin}`,
          substituted: `${fmt(wFin)} / (${fmt(t.span * 1e3)} / ${t.basis.deflection.netFin}) = ${fmt(wFin / ((t.span * 1e3) / t.basis.deflection.netFin))}`,
          values: [...values, v("wfin", wFin, "mm")], utilization: wFin / ((t.span * 1e3) / t.basis.deflection.netFin), limit: 1, combination, at: `point ${point}`,
        },
      ];
      for (const c of checks) if (!worst.has(c.id) || c.utilization > worst.get(c.id)!.utilization) worst.set(c.id, c);
    }
  }
  const unspecified = model.points.length - t.joints.length;
  const notes = [
    `Joint slip comes only from the ${t.joints.length} specified joint${t.joints.length === 1 ? "" : "s"}; the other ${unspecified} points are taken as rigid, so the deflection is underestimated by their slip.`,
    "The gusset plates are taken as rigid, and each fastener group's slip modulus as equal in every direction.",
  ];
  return { checks: [...worst.values()], notes };
}
