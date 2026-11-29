import type { LineElementForces } from "@awatif/components";
import type { Check } from "../check";
import {
  bending,
  buckling,
  compression,
  compressionBending,
  lateralTorsional,
  shear,
  tension,
  tensionBending,
  type MemberData,
} from "./checks";

// Forces at one section of a member: N tension positive (kN), moments about y
// (in the truss plane) and z (kNm), shears along z (in the plane) and y (kN).
export type Station = { x: number; N: number; My: number; Mz: number; Vz: number; Vy: number };

export type Member = MemberData & {
  kcr: number;
  lengths: { y: number; z: number; lateral: number }; // effective lengths, m
  nodeLoaded: boolean; // 9.2.1(1): a truss loaded predominantly at its nodes
};

const TINY = 1e-9;

// Every clause at every station; the report keeps the worst station of each equation.
export function checkMember(member: Member, stations: Station[]): Check[] {
  const worst = new Map<string, Check>();
  for (const station of stations) {
    for (const check of atStation(member, station)) {
      const previous = worst.get(check.id);
      if (!previous || check.utilization / check.limit > previous.utilization / previous.limit)
        worst.set(check.id, { ...check, at: `x = ${station.x.toFixed(3)} m` });
    }
  }
  return [...worst.values()];
}

function atStation(m: Member, s: Station): Check[] {
  const f = { N: Math.abs(s.N) < TINY ? 0 : s.N, My: Math.abs(s.My), Mz: Math.abs(s.Mz) };
  const bent = f.My > TINY || f.Mz > TINY;
  const lef = { y: m.lengths.y * 1e3, z: m.lengths.z * 1e3 };
  const checks: Check[] = [];
  if (f.N > 0) checks.push(tension(f, m), ...(bent ? tensionBending(f, m) : []));
  if (f.N < 0) {
    checks.push(compression(f, m));
    const columns = buckling(f, m, lef);
    checks.push(...(columns.length ? columns : bent ? compressionBending(f, m, m.nodeLoaded ? 0.9 : 1) : []));
  }
  if (f.N === 0 && bent) checks.push(...bending(f, m));
  if (f.My > TINY) checks.push(lateralTorsional(f, m, m.lengths.lateral * 1e3, lef.z));
  if (Math.abs(s.Vz) > TINY) checks.push(shear(Math.abs(s.Vz), m, m.kcr, "z"));
  if (Math.abs(s.Vy) > TINY) checks.push(shear(Math.abs(s.Vy), m, m.kcr, "y"));
  return checks;
}

// Core's element forces as stations at the element ends, in this tool's signs:
// core's N is compression positive. Core gives each element one axial force and
// one shear, the values at its middle (its element forces come from the end
// displacements and leave out the load inside the element). So N and V at an
// element end are interpolated between the neighbouring middles and extrapolated
// at the ends of the line: exact for a uniformly distributed load. The end moments
// miss only wΔ²/12 of each element's own load, under 0.1 % at 40 elements a chord.
// shortcut: equal element lengths assumed, as line-mesh makes them; pass element lengths if a mesh ever varies.
export function stationsOf({ elementForces: e }: LineElementForces, length: number): Station[] {
  const n = e.length;
  const atNode = (key: "N" | "Vz" | "Vy", j: number) => {
    const mid = e.map((f) => (f[key][0] + f[key][1]) / 2);
    if (n === 1) return mid[0];
    if (j === 0) return mid[0] + (mid[0] - mid[1]) / 2;
    if (j === n) return mid[n - 1] + (mid[n - 1] - mid[n - 2]) / 2;
    return (mid[j - 1] + mid[j]) / 2;
  };
  return e.flatMap((f, i) =>
    ([0, 1] as const).map((end) => ({
      x: ((i + end) * length) / n,
      N: -atNode("N", i + end),
      My: f.My[end],
      Mz: f.Mz[end],
      Vz: atNode("Vz", i + end),
      Vy: atNode("Vy", i + end),
    })),
  );
}
