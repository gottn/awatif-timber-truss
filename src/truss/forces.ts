// Reading core's results for a truss: line forces, end forces on nodes, joints.
import type { JointGroup, JointInput } from "../joints/joint";
import type { Vec } from "../joints/plate";
import { stationsOf } from "../member/design";
import { timber } from "../member/materials";
import type { MemberParams } from "../member/template";
import type { Analysis, JointSpec, Model } from "./model";

export const nodeOf = (a: Analysis, point: number) => a.geometryMapping.pointToNodes.get(point)![0];

export const lineLength = (m: Model, line: number) => {
  const [p, q] = m.lines[line - 1].map((id) => m.points[id - 1]);
  return Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
};

export function lineForces(a: Analysis, line: number) {
  const elementIndices = a.geometryMapping.lineToElements.get(line)!;
  return { elementIndices, elementForces: elementIndices.map((e) => a.internalForces.get(e)!) };
}

export const paramsOf = (m: Model, line: number) =>
  m.design.find((e) => e.templateId === "timber-truss:member" && e.geometry.includes(line))!.params as unknown as MemberParams;

// lSolver's element axes in the xz plane: x along the element, z in the vertical
// plane (getTransformationMatrix); vertical elements take local z along ∓x
function axes(a: Analysis, element: number) {
  const [n0, n1] = a.elements[element];
  const dx = a.nodes[n1][0] - a.nodes[n0][0];
  const dz = a.nodes[n1][2] - a.nodes[n0][2];
  const L = Math.hypot(dx, dz);
  const u: Vec = [dx / L, dz / L];
  if (Math.abs(u[0]) < 1e-12) return { u, w: (u[1] > 0 ? [-1, 0] : [1, 0]) as Vec };
  const s = Math.sign(u[0]);
  return { u, w: [-s * u[1], s * u[0]] as Vec };
}

// The force (kN, xz plane) a line's end puts on the node at `point`, its end moment
// (kNm) and end shear (kN). Core's N is compression positive: a compressed member
// pushes its end nodes away.
export function endForce(a: Analysis, m: Model, line: number, point: number) {
  const elements = a.geometryMapping.lineToElements.get(line)!;
  const atStart = m.lines[line - 1][0] === point;
  const element = atStart ? elements[0] : elements[elements.length - 1];
  const f = a.internalForces.get(element)!;
  const { u, w } = axes(a, element);
  const station = (s => (atStart ? s[0] : s[s.length - 1]))(stationsOf(lineForces(a, line), lineLength(m, line)));
  const V = station.Vz;
  const N = -station.N; // back to core's sign
  const sign = atStart ? 1 : -1;
  return {
    force: [sign * (-N * u[0] + V * w[0]), sign * (-N * u[1] + V * w[1])] as Vec,
    moment: atStart ? f.My[0] : f.My[1],
    shear: V,
  };
}

// A joint as joint.ts takes it, with each group's force from the analysis
export function jointInput(m: Model, a: Analysis, j: JointSpec): JointInput {
  const [px, , pz] = m.points[j.point - 1];
  const groups = j.groups.map((g): JointGroup => {
    const [p, q] = m.lines[g.lines[0] - 1];
    const far = m.points[(p === j.point ? q : p) - 1];
    const ends = g.lines.map((line) => endForce(a, m, line, j.point));
    const params = paramsOf(m, g.lines[0]);
    return {
      name: g.name,
      member: { b: params.b, h: params.h, timber: timber(params.material) },
      origin: [px * 1e3, pz * 1e3],
      angle: (Math.atan2(far[2] - pz, far[0] - px) * 180) / Math.PI,
      fasteners: g.fasteners,
      force: g.balance ? undefined : ends.reduce<Vec>((s, e) => [s[0] + e.force[0], s[1] + e.force[1]], [0, 0]),
      ends: g.lines.length === 1,
      shears: [ends[0].shear, ends[1]?.shear ?? 0],
      plateEdge: g.plateEdge,
    };
  });
  return j.kind === "nailed-plywood"
    ? { name: j.name, kind: j.kind, plywood: j.plywood, nail: j.nail, groups }
    : { name: j.name, kind: j.kind, plate: j.plate, bolt: j.bolt, groups };
}
