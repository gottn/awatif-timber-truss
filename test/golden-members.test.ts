// Golden layer 2: member checks of the worked example, with given forces,
// factors and material values, against independent hand calculations.
import { describe, expect, test } from "vitest";
import expected from "../examples/fink-truss/expected.json";
import { EN338, checks, type Check, type Timber } from "../src";

type Case = (typeof expected.members)[number] & { lef?: number };

const materials = Object.fromEntries(
  Object.entries(expected.materials).map(([name, { base, source, ...values }]) => [
    name,
    { ...EN338[base], ...values, name, source } as Timber,
  ]),
);

function run(c: Case): number {
  const m = {
    section: { b: c.section[0], h: c.section[1] },
    timber: materials[c.material],
    factors: { kmod: c.kmod, gammaM: 1.3 },
  };
  const f = { N: c.forces.N, My: (c.forces as { My?: number }).My ?? 0, Mz: 0 };
  const only = (list: Check[]) => list.find((x) => x.id === c.check)!.utilization;
  if (c.check === "6.1") return checks.tension(f, m).utilization;
  if (c.check === "6.17") return only(checks.tensionBending(f, m));
  return only(checks.buckling(f, m, { y: c.lef! * 1e3, z: c.lef! * 1e3 }));
}

describe("member checks of the worked example", () => {
  for (const c of expected.members as Case[]) {
    test(`${c.member}, eq. (${c.check})`, () => expect(run(c)).toBeCloseTo(c.expected, 3));
  }
});
