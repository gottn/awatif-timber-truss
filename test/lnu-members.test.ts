// Golden layer 2: the report's own member forces and factors through the
// check functions. Expected values come from an independent hand calculation;
// where the report is wrong, the corrected value is expected and the report's
// mistake, put back in, must reproduce the printed number.
import { describe, expect, test } from "vitest";
import expected from "../examples/lnu-truss/expected.json";
import { EN338, checks, type Check, type Timber } from "../src";

type Case = (typeof expected.members)[number] & { lef?: number; printedWith?: { i?: number; My?: number } };

const materials = Object.fromEntries(
  Object.entries(expected.materials).map(([name, { base, source, ...values }]) => [
    name,
    { ...EN338[base], ...values, name, source } as Timber,
  ]),
);

function run(c: Case, override: { i?: number; My?: number } = {}): number {
  const m = {
    section: { b: c.section[0], h: c.section[1] },
    timber: materials[c.material],
    factors: { kmod: c.kmod, gammaM: 1.3 },
  };
  const f = { N: c.forces.N, My: override.My ?? (c.forces as { My?: number }).My ?? 0, Mz: 0 };
  const only = (list: Check[]) => list.find((x) => x.id === c.check)!.utilization;
  if (c.check === "6.1") return checks.tension(f, m).utilization;
  if (c.check === "6.17") return only(checks.tensionBending(f, m));
  if (override.i) {
    // the report's radius of gyration, which the section cannot give
    const { kc } = checks.instability(c.lef! * 1e3, override.i, m.timber);
    return (-f.N * 1e3) / (c.section[0] * c.section[1]) / (kc * ((c.kmod * m.timber.fc0k) / 1.3));
  }
  return only(checks.buckling(f, m, { y: c.lef! * 1e3, z: c.lef! * 1e3 }));
}

describe("members of the 2018 course project", () => {
  for (const c of expected.members as Case[]) {
    test(`${c.member} (p${c.page}, eq. ${c.check}): ${c.status}`, () => {
      expect(run(c)).toBeCloseTo(c.expected, 3);
      // the printed value, to its three decimals, from the report's own inputs
      const printed = c.status === "reference" ? run(c) : run(c, c.printedWith);
      expect(Math.abs(printed - c.printed)).toBeLessThanOrEqual(0.0006);
    });
  }
});
