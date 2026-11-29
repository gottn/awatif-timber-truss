// Fastener forces in a gusset joint by the elastic method (Swedish Wood, Design
// of timber structures Vol. 1, 4.15.1), extended to several fastener groups on
// one rigid plate: each group carries its member's force through its centroid,
// one group balances the others, and the plate's moment is shared between the
// groups by their polar moments, which assumes equal fastener slip moduli. A
// fastener's share of its group's moment acts at right angles to its radius.
export type Vec = [number, number];

export type PlateGroup = {
  origin: Vec; // mm, global: where the member's local x starts (its end, on its axis)
  angle: number; // degrees: the member axis, pointing from the origin into the member
  fasteners: Vec[]; // mm, local: x along the axis, y across it
  force?: Vec; // kN, global: the member's force on the plate; one group leaves it out and balances the rest
};

export type FastenerForce = {
  local: Vec;
  force: Vec; // kN, on the plate; the timber gets the opposite
  magnitude: number; // kN
  alpha: number; // degrees, between the force and the grain, 0-90
  parallel: number; // kN, along the grain
};

export type GroupForces = { centroid: Vec; polar: number; force: Vec; moment: number; fasteners: FastenerForce[] };

const cross = (a: Vec, b: Vec) => a[0] * b[1] - a[1] * b[0];
const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1]];
const scale = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k];

export const axisOf = (angle: number): Vec => [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)];
export const toGlobal = (g: Pick<PlateGroup, "origin" | "angle">, [x, y]: Vec): Vec => {
  const [ux, uy] = axisOf(g.angle);
  return [g.origin[0] + x * ux - y * uy, g.origin[1] + x * uy + y * ux];
};

// Plate moment in kN·mm and each group's forces
export function plateForces(groups: PlateGroup[]): { moment: number; groups: GroupForces[] } {
  const free = groups.filter((g) => !g.force);
  if (free.length !== 1) throw new Error(`a gusset needs exactly one group that balances the others, found ${free.length}`);
  const given = groups.reduce<Vec>((sum, g) => (g.force ? add(sum, g.force) : sum), [0, 0]);
  const forces = groups.map((g) => g.force ?? scale(given, -1));

  const placed = groups.map((g) => {
    const points = g.fasteners.map((f) => toGlobal(g, f));
    const centroid = scale(points.reduce(add, [0, 0]), 1 / points.length);
    const radii = points.map((p): Vec => [p[0] - centroid[0], p[1] - centroid[1]]);
    return { centroid, radii, polar: radii.reduce((s, r) => s + r[0] ** 2 + r[1] ** 2, 0) };
  });
  const moment = placed.reduce((s, p, i) => s + cross(p.centroid, forces[i]), 0);
  const totalPolar = placed.reduce((s, p) => s + p.polar, 0);

  return {
    moment,
    groups: placed.map((p, i) => {
      const share = totalPolar > 0 ? (-moment * p.polar) / totalPolar : 0;
      const axis = axisOf(groups[i].angle);
      const n = p.radii.length;
      return {
        centroid: p.centroid,
        polar: p.polar,
        force: forces[i],
        moment: share,
        fasteners: p.radii.map((r, k) => {
          const f = add(scale(forces[i], 1 / n), p.polar > 0 ? scale([-r[1], r[0]], share / p.polar) : [0, 0]);
          const magnitude = Math.hypot(f[0], f[1]);
          const parallel = Math.abs(f[0] * axis[0] + f[1] * axis[1]);
          const alpha = magnitude > 0 ? (Math.acos(Math.min(1, parallel / magnitude)) * 180) / Math.PI : 0;
          return { local: groups[i].fasteners[k], force: f, magnitude, alpha, parallel };
        }),
      };
    }),
  };
}
