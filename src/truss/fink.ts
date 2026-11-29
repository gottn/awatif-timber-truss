// A Fink (W) roof truss: top chord in quarters, bottom chord in thirds, as in the
// 2018 course project. Points and lines are numbered as in its FE model.
import { type Basis, recommended } from "../basis";
import { type Actions, type LoadCase, type Variable, combinations, recommendedActions } from "../combinations";
import type { Duration, ServiceClass } from "../factors";
import type { Timber } from "../member/materials";
import { timberTruss } from "../plugin";
import type { BearingSpec, Entry, MemberSpec, TrussModel } from "./model";

export type FinkSection = { b: number; h: number; material: string | Timber }; // mm

export type FinkOptions = {
  span: number; // m
  pitch: number; // degrees
  spacing: number; // m between trusses
  topChord: FinkSection;
  bottomChord: FinkSection;
  webs: FinkSection;
  serviceClass: ServiceClass;
  // characteristic loads in kN/m²: roof on the roof surface, ceiling and snow on plan
  loads: { roof: number; ceiling: number; snow?: { load: number; action: Variable; duration: Duration } };
  restraint?: { top?: number; bottom?: number }; // m between out-of-plane restraints; default each bay
  bearing?: { length: number; overhang: number }; // mm, at each heel
  splices?: { line: number; at: number }[]; // a joint point this many m from the line's start
  divisions?: number; // mesh elements per chord line
  basis?: Basis;
  actions?: Actions;
};

type Role = "top" | "bottom" | "web";

export function finkTruss(o: FinkOptions): TrussModel {
  const L = o.span;
  const h = (L / 2) * Math.tan((o.pitch * Math.PI) / 180);
  const points: [number, number, number][] = [
    [0, 0, 0], [L / 4, 0, h / 2], [L / 2, 0, h], [(3 * L) / 4, 0, h / 2], [L, 0, 0], [(2 * L) / 3, 0, 0], [L / 3, 0, 0],
  ];
  const lines: [number, number][] = [[1, 2], [2, 3], [3, 4], [4, 5], [1, 7], [7, 6], [6, 5], [7, 2], [7, 3], [6, 3], [6, 4]];
  const roles: Role[] = ["top", "top", "top", "top", "bottom", "bottom", "bottom", "web", "web", "web", "web"];
  const length = ([a, b]: [number, number]) => Math.hypot(points[b - 1][0] - points[a - 1][0], points[b - 1][2] - points[a - 1][2]);
  const bay = lines.map(length); // effective lengths follow the bays, whatever splices cut them into
  const members: MemberSpec[] = lines.map(([a, b], i) => ({ name: `${roles[i] === "web" ? "web" : `${roles[i]} chord`} ${a}-${b}`, lines: [i + 1] }));

  for (const s of o.splices ?? []) {
    const [a, b] = lines[s.line - 1];
    const t = s.at / length([a, b]);
    if (!(t > 0 && t < 1)) throw new Error(`splice at ${s.at} m is outside line ${s.line}`);
    points.push([0, 1, 2].map((k) => points[a - 1][k] + t * (points[b - 1][k] - points[a - 1][k])) as [number, number, number]);
    lines[s.line - 1] = [a, points.length];
    lines.push([points.length, b]);
    roles.push(roles[s.line - 1]);
    bay.push(bay[s.line - 1]);
    members.find((m) => m.lines.includes(s.line))!.lines.push(lines.length);
  }

  const ids = (role: Role) => lines.flatMap((_, i) => (roles[i] === role ? [i + 1] : []));
  const lineFrom = (point: number, role: Role, end: 0 | 1) => lines.findIndex((l, i) => roles[i] === role && l[end] === point) + 1;
  const section = (role: Role) => (role === "top" ? o.topChord : role === "bottom" ? o.bottomChord : o.webs);
  const restraint = (role: Role, i: number) => (role === "top" ? o.restraint?.top : role === "bottom" ? o.restraint?.bottom : undefined) ?? bay[i];

  const cases: LoadCase[] = [
    { name: "G", action: "permanent", duration: "permanent" },
    ...(o.loads.snow ? [{ name: "S", action: o.loads.snow.action, duration: o.loads.snow.duration }] : []),
  ];
  const actions = o.actions ?? recommendedActions;
  const combos = combinations(cases, actions);
  const deflection = [3, 6, 7]; // the apex and the bottom chord's panel points
  const cos = Math.cos((o.pitch * Math.PI) / 180);
  const line = (name: string, geometry: number[], w: number, loadCase: string): Entry =>
    ({ name, templateId: "distributed-load", geometry, params: { w, direction: "global-z" }, loadCase });

  const bearings: BearingSpec[] = [1, 5].map((point) => {
    const l = o.bearing?.length ?? 100;
    return {
      name: `bearing at ${point}`, point, line: lineFrom(point, "bottom", point === 1 ? 0 : 1),
      length: l, ends: [o.bearing?.overhang ?? 0, 1e9], support: "discrete", l1: L * 1e3 - l,
    };
  });

  return {
    points,
    lines,
    loadCases: [...cases.map((c) => c.name), ...deflection.map((p) => `unit ${p}`)],
    loadCombinations: combos.map(({ name, factors }) => ({ name, factors })),
    supports: [
      { name: "Roller", templateId: "point-support", geometry: [1], params: { type: "x-roller" } },
      { name: "Pin", templateId: "point-support", geometry: [5], params: { type: "pinned" } },
    ],
    releases: [
      { name: "Heel left", templateId: "releases", geometry: [lineFrom(1, "top", 0)], params: { type: "start" } },
      { name: "Heel right", templateId: "releases", geometry: [lineFrom(5, "top", 1)], params: { type: "end" } },
      { name: "Apex", templateId: "releases", geometry: [lineFrom(3, "top", 0)], params: { type: "start" } },
      { name: "Webs", templateId: "releases", geometry: ids("web"), params: { type: "both-ends" } },
    ],
    loads: [
      line("Roof", ids("top"), -o.loads.roof * o.spacing, "G"),
      line("Ceiling", ids("bottom"), -o.loads.ceiling * o.spacing, "G"),
      ...(o.loads.snow ? [line("Snow", ids("top"), -o.loads.snow.load * o.spacing * cos, "S")] : []),
      ...deflection.map((p): Entry => ({ name: `Unit load at ${p}`, templateId: "point-load", geometry: [p], params: { Fx: 0, Fy: 0, Fz: -1, Mx: 0, My: 0, Mz: 0 }, loadCase: `unit ${p}` })),
    ],
    mesh: [{ name: "Chords", templateId: "line-mesh", geometry: [...ids("top"), ...ids("bottom")], params: { divisions: o.divisions ?? 40 } }],
    design: lines.map((_, i): Entry => {
      const s = section(roles[i]);
      return {
        name: members.find((m) => m.lines.includes(i + 1))!.name,
        templateId: "timber-truss:member",
        geometry: [i + 1],
        params: {
          b: s.b, h: s.h, material: s.material, serviceClass: o.serviceClass, loadDuration: "permanent",
          lengths: { y: bay[i], z: restraint(roles[i], i), lateral: restraint(roles[i], i) },
          basis: o.basis ?? recommended,
        },
      };
    }),
    plugins: [timberTruss],
    truss: {
      description: `Fink truss, ${L} m span, ${o.pitch}° pitch, at ${o.spacing} m centres`,
      inputs: { pitch: o.pitch, spacing: o.spacing, loads: o.loads },
      span: L, serviceClass: o.serviceClass, basis: o.basis ?? recommended, actions,
      cases, combinations: combos, members, joints: [], bearings, deflection,
    },
  };
}
