// Member checks against eurocodepy, an independent EC5 implementation (see
// scripts/oracle.py, which wrote the fixture). Lateral torsional buckling is
// compared only where both give kcrit = 1: for solid softwood rectangular
// sections EC5 prescribes eq. (6.32), which this tool uses; eurocodepy uses the
// general eq. (6.31) with G0,05 = 0.67 Gmean, which gives kcrit 3-4 % lower.
import { expect, test } from "vitest";
import oracle from "./fixtures/oracle/eurocodepy-members.json";
import { EN338, checks, kmodSolid, type Duration, type ServiceClass } from "../src";

test("eurocodepy agrees on every comparable check to 1e-6", () => {
  let compared = 0;
  const same = (ours: number, theirs: number, label: string) => {
    expect(ours, label).toBeCloseTo(theirs, 6);
    compared++;
  };
  for (const { id, input: c, result: r } of oracle.cases) {
    const m = {
      section: { b: c.b, h: c.h },
      timber: EN338[c.grade],
      factors: { kmod: kmodSolid(c.serviceClass as ServiceClass, c.duration as Duration), gammaM: 1.3 },
    };
    const f = { N: c.N, My: c.My, Mz: c.Mz };
    const bent = c.My > 0 || c.Mz > 0;
    const pick = (list: { id: string; utilization: number }[], key: string) => list.find((x) => x.id === key)!.utilization;
    const label = (eq: string) => `case ${id}, eq. ${eq}`;

    if (c.N > 0 && bent) {
      const t = checks.tensionBending(f, m);
      same(pick(t, "6.17"), r.check1, label("6.17"));
      same(pick(t, "6.18"), r.check2, label("6.18"));
    } else if (c.N > 0) same(checks.tension(f, m).utilization, r.check1, label("6.1"));
    if (c.N === 0 && bent) {
      const b = checks.bending(f, m);
      same(pick(b, "6.11"), r.check1, label("6.11"));
      same(pick(b, "6.12"), r.check2, label("6.12"));
    }
    if (c.N < 0) {
      const cb = checks.compressionBending(f, m);
      same(pick(cb, "6.19"), r.check1, label("6.19"));
      same(pick(cb, "6.20"), r.check2, label("6.20"));
      const columns = checks.buckling(f, m, c.lef);
      if (columns.length) same(Math.max(...columns.map((x) => x.utilization)), r.check3, label("6.23/6.24"));
    }
    const p = checks.properties(m.section);
    same(checks.instability(c.lef.y, p.iy, m.timber).kc, r.kcy, label("kc,y"));
    same(checks.instability(c.lef.z, p.iz, m.timber).kc, r.kcz, label("kc,z"));
    if (c.My > 0 && (c.N < 0 || c.Mz === 0)) {
      const ltb = checks.lateralTorsional(f, m, c.lef.lateral, c.lef.z);
      const kcrit = ltb.values.find((x) => x.symbol === "kcrit")!.value;
      if (kcrit === 1 && r.kcrit === 1) same(ltb.utilization, r.check4, label(ltb.id));
    }
    if (c.Vz) same(checks.shear(c.Vz, m, 0.67, "z").utilization, r.shearZ, label("6.13 z"));
    if (c.Vy) same(checks.shear(c.Vy, m, 0.67, "y").utilization, r.shearY, label("6.13 y"));
  }
  expect(compared).toBeGreaterThanOrEqual(70);
  console.log(`compared ${compared} values with eurocodepy`);
});
