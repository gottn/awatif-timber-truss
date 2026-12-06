// EN 1995-1-1 member checks, one function per clause, restructured from core
// 3.2.0's components/design/timber-member (MIT, see LICENSE). Inputs in kN, kNm and mm;
// N is tension positive; moments are magnitudes. Bending about y is bending in
// the truss plane (depth h), about z out of it (width b).
import { type Check, type Value, fmt, v } from "../check";
import type { Timber } from "./materials";

export type Section = { b: number; h: number };
export type Factors = { kmod: number; gammaM: number };
export type MemberData = { section: Section; timber: Timber; factors: Factors };
export type Forces = { N: number; My: number; Mz: number };

const KM = 0.7; // 6.1.6(2), rectangular solid timber
const BETA_C = 0.2; // 6.3.2(3), eq. (6.29), solid timber

export function properties({ b, h }: Section) {
  return { A: b * h, Wy: (b * h * h) / 6, Wz: (h * b * b) / 6, iy: h / Math.sqrt(12), iz: b / Math.sqrt(12) };
}

// 3.2(3), eq. (3.1): the depth in bending, the largest dimension in tension
export const kh = (size: number, rhok: number) =>
  rhok <= 700 && size < 150 ? Math.min((150 / size) ** 0.2, 1.3) : 1;

const designValue = (fk: number, f: Factors) => (f.kmod * fk) / f.gammaM; // eq. (2.14)

const strength = (symbol: string, fk: number, m: MemberData, k = 1): [number, Value[]] => {
  const fd = k * designValue(fk, m.factors);
  const values = [
    v(symbol.startsWith("fm") ? "fm,k" : `${symbol},k`, fk, "N/mm²", m.timber.source),
    v("kmod", m.factors.kmod, "", "Table 3.1"),
    v("γM", m.factors.gammaM, "", "Table 2.3"),
    ...(k === 1 ? [] : [v("kh", k, "", "3.2(3), eq. (3.1)")]),
    v(`${symbol},d`, fd, "N/mm²", k === 1 ? "eq. (2.14)" : "kh · kmod · fk / γM, eq. (2.14)"),
  ];
  return [fd, values];
};

function stresses(f: Forces, m: MemberData) {
  const p = properties(m.section);
  const s = { axial: (Math.abs(f.N) * 1e3) / p.A, my: (f.My * 1e6) / p.Wy, mz: (f.Mz * 1e6) / p.Wz };
  const values = [
    v("A", p.A, "mm²"),
    ...(f.My ? [v("My,d", f.My, "kNm", "analysis"), v("Wy", p.Wy, "mm³", "b h² / 6"), v("σm,y,d", s.my, "N/mm²")] : []),
    ...(f.Mz ? [v("Mz,d", f.Mz, "kNm", "analysis"), v("Wz", p.Wz, "mm³", "h b² / 6"), v("σm,z,d", s.mz, "N/mm²")] : []),
  ];
  return { s, values };
}

// Bending strengths with kh on each axis's own depth
function bendingStrengths(m: MemberData) {
  const [fmy, vy] = strength("fm,y", m.timber.fmk, m, kh(m.section.h, m.timber.rhok));
  const [fmz, vz] = strength("fm,z", m.timber.fmk, m, kh(m.section.b, m.timber.rhok));
  return { fmy, fmz, values: [...vy, ...(m.section.b === m.section.h ? [] : vz)] };
}

// The bending terms of eqs (6.11), (6.17), (6.19), (6.23), with km on the minor term
const bendingTerms = (my: number, fmy: number, mz: number, fmz: number, kmOnY: boolean) =>
  kmOnY ? KM * (my / fmy) + mz / fmz : my / fmy + KM * (mz / fmz);

const bendingText = (my: number, fmy: number, mz: number, fmz: number, kmOnY: boolean) =>
  [
    my ? `${kmOnY ? "0.7 · " : ""}${fmt(my)} / ${fmt(fmy)}` : "",
    mz ? `${kmOnY ? "" : "0.7 · "}${fmt(mz)} / ${fmt(fmz)}` : "",
  ]
    .filter(Boolean)
    .join(" + ");

// 6.1.2, eq. (6.1)
export function tension(f: Forces, m: MemberData): Check {
  const { s, values } = stresses(f, m);
  const [ft, fv] = strength("ft,0", m.timber.ft0k, m, kh(Math.max(m.section.b, m.section.h), m.timber.rhok));
  const u = s.axial / ft;
  return {
    id: "6.1", clause: "6.1.2, eq. (6.1)", title: "Tension parallel to the grain",
    formula: "σt,0,d / ft,0,d ≤ 1",
    substituted: `${fmt(s.axial)} / ${fmt(ft)} = ${fmt(u)}`,
    values: [v("Nt,0,d", f.N, "kN", "analysis"), values[0], v("σt,0,d", s.axial, "N/mm²", "N / A"), ...fv],
    utilization: u, limit: 1,
  };
}

// 6.1.4, eq. (6.2)
export function compression(f: Forces, m: MemberData): Check {
  const { s, values } = stresses(f, m);
  const [fc, fv] = strength("fc,0", m.timber.fc0k, m);
  const u = s.axial / fc;
  return {
    id: "6.2", clause: "6.1.4, eq. (6.2)", title: "Compression parallel to the grain",
    formula: "σc,0,d / fc,0,d ≤ 1",
    substituted: `${fmt(s.axial)} / ${fmt(fc)} = ${fmt(u)}`,
    values: [v("Nc,0,d", -f.N, "kN", "analysis"), values[0], v("σc,0,d", s.axial, "N/mm²", "N / A"), ...fv],
    utilization: u, limit: 1,
  };
}

// 6.1.6, eqs (6.11) and (6.12)
export function bending(f: Forces, m: MemberData): Check[] {
  const { s, values } = stresses(f, m);
  const fm = bendingStrengths(m);
  return ([["6.11", false], ["6.12", true]] as const).map(([id, kmOnY]) => {
    const u = bendingTerms(s.my, fm.fmy, s.mz, fm.fmz, kmOnY);
    return {
      id, clause: `6.1.6, eq. (${id})`, title: "Bending",
      formula: kmOnY ? "km σm,y,d / fm,y,d + σm,z,d / fm,z,d ≤ 1" : "σm,y,d / fm,y,d + km σm,z,d / fm,z,d ≤ 1",
      substituted: `${bendingText(s.my, fm.fmy, s.mz, fm.fmz, kmOnY)} = ${fmt(u)}`,
      values: [...values, ...fm.values, v("km", KM, "", "6.1.6(2)")],
      utilization: u, limit: 1,
    };
  });
}

// 6.1.7, eq. (6.13), with the cracked width bef = kcr b of 6.1.7(2)
export function shear(V: number, m: MemberData, kcr: number, plane: "y" | "z"): Check {
  const { b, h } = m.section;
  const tau = (1.5 * V * 1e3) / (kcr * b * h);
  const [fvd, fv] = strength("fv", m.timber.fvk, m);
  const u = tau / fvd;
  return {
    id: `6.13 ${plane}`, clause: "6.1.7, eq. (6.13)",
    title: plane === "z" ? "Shear in the truss plane" : "Shear out of the truss plane",
    formula: "τd = 1.5 Vd / (kcr b h);  τd / fv,d ≤ 1",
    substituted: `1.5 · ${fmt(V * 1e3)} / (${fmt(kcr)} · ${fmt(b)} · ${fmt(h)}) = ${fmt(tau)};  ${fmt(tau)} / ${fmt(fvd)} = ${fmt(u)}`,
    values: [v("Vd", V, "kN", "analysis"), v("kcr", kcr, "", "6.1.7(2)"), v("τd", tau, "N/mm²"), ...fv],
    utilization: u, limit: 1,
  };
}

// 6.1.5, eqs (6.3) and (6.4): a member bearing on a support or a cross member.
// `ends` are the distances from each edge of the contact to the member's end or
// half way to the next bearing, which cap the 30 mm extension.
export function bearing(
  F: number,
  m: MemberData,
  contact: { length: number; ends: [number, number]; support: "continuous" | "discrete"; l1: number },
): Check {
  const { b, h } = m.section;
  const { length: l, ends, support, l1 } = contact;
  const lef = l + ends.reduce((sum, a) => sum + Math.max(0, Math.min(30, a, l)), 0);
  const kc90 = l1 >= 2 * h ? (support === "continuous" ? 1.25 : 1.5) : 1;
  const sigma = (F * 1e3) / (b * lef);
  const [fc90, fv] = strength("fc,90", m.timber.fc90k, m);
  const u = sigma / (kc90 * fc90);
  return {
    id: "6.3", clause: "6.1.5, eqs (6.3) and (6.4)", title: "Compression perpendicular to the grain (bearing)",
    formula: "σc,90,d = Fc,90,d / (b lef);  σc,90,d / (kc,90 fc,90,d) ≤ 1",
    substituted: `${fmt(F * 1e3)} / (${fmt(b)} · ${fmt(lef)}) = ${fmt(sigma)};  ${fmt(sigma)} / (${fmt(kc90)} · ${fmt(fc90)}) = ${fmt(u)}`,
    values: [
      v("Fc,90,d", F, "kN", "analysis"), v("l", l, "mm", "input"), v("lef", lef, "mm", "6.1.5(1): l + 30 mm a side, capped"),
      v("kc,90", kc90, "", kc90 === 1 ? "6.1.5(2)" : support === "continuous" ? "6.1.5(3)" : "6.1.5(4)"),
      v("σc,90,d", sigma, "N/mm²"), ...fv,
    ],
    utilization: u, limit: 1,
  };
}

// 6.2.3, eqs (6.17) and (6.18)
export function tensionBending(f: Forces, m: MemberData): Check[] {
  const { s, values } = stresses(f, m);
  const [ft, ftv] = strength("ft,0", m.timber.ft0k, m, kh(Math.max(m.section.b, m.section.h), m.timber.rhok));
  const fm = bendingStrengths(m);
  return ([["6.17", false], ["6.18", true]] as const).map(([id, kmOnY]) => {
    const u = s.axial / ft + bendingTerms(s.my, fm.fmy, s.mz, fm.fmz, kmOnY);
    return {
      id, clause: `6.2.3, eq. (${id})`, title: "Combined bending and axial tension",
      formula: `σt,0,d / ft,0,d + ${kmOnY ? "km σm,y,d / fm,y,d + σm,z,d / fm,z,d" : "σm,y,d / fm,y,d + km σm,z,d / fm,z,d"} ≤ 1`,
      substituted: `${fmt(s.axial)} / ${fmt(ft)} + ${bendingText(s.my, fm.fmy, s.mz, fm.fmz, kmOnY)} = ${fmt(u)}`,
      values: [v("Nt,0,d", f.N, "kN", "analysis"), ...values, v("σt,0,d", s.axial, "N/mm²"), ...ftv, ...fm.values, v("km", KM, "", "6.1.6(2)")],
      utilization: u, limit: 1,
    };
  });
}

// 6.2.4, eqs (6.19) and (6.20); 9.2.1(1) lowers the limit to 0.9 in a truss loaded at its nodes
export function compressionBending(f: Forces, m: MemberData, limit = 1): Check[] {
  const { s, values } = stresses(f, m);
  const [fc, fcv] = strength("fc,0", m.timber.fc0k, m);
  const fm = bendingStrengths(m);
  return ([["6.19", false], ["6.20", true]] as const).map(([id, kmOnY]) => {
    const u = (s.axial / fc) ** 2 + bendingTerms(s.my, fm.fmy, s.mz, fm.fmz, kmOnY);
    return {
      id, clause: `6.2.4, eq. (${id})${limit < 1 ? " with 9.2.1(1)" : ""}`, title: "Combined bending and axial compression",
      formula: `(σc,0,d / fc,0,d)² + ${kmOnY ? "km σm,y,d / fm,y,d + σm,z,d / fm,z,d" : "σm,y,d / fm,y,d + km σm,z,d / fm,z,d"} ≤ ${limit}`,
      substituted: `(${fmt(s.axial)} / ${fmt(fc)})² + ${bendingText(s.my, fm.fmy, s.mz, fm.fmz, kmOnY)} = ${fmt(u)}`,
      values: [v("Nc,0,d", -f.N, "kN", "analysis"), ...values, v("σc,0,d", s.axial, "N/mm²"), ...fcv, ...fm.values, v("km", KM, "", "6.1.6(2)")],
      utilization: u, limit,
    };
  });
}

// 6.3.2, eqs (6.21)/(6.22) and (6.25)–(6.29): slenderness and instability factor
export function instability(lef: number, i: number, t: Timber) {
  const lambda = lef / i;
  const lambdaRel = (lambda / Math.PI) * Math.sqrt(t.fc0k / t.E005);
  const k = 0.5 * (1 + BETA_C * (lambdaRel - 0.3) + lambdaRel ** 2);
  const kc = lambdaRel <= 0.3 ? 1 : 1 / (k + Math.sqrt(k ** 2 - lambdaRel ** 2));
  return { lambda, lambdaRel, k, kc };
}

// 6.3.2, eqs (6.23) and (6.24). Empty when both relative slendernesses are at
// most 0.3: then 6.3.2(2) sends the check to eqs (6.19) and (6.20).
export function buckling(f: Forces, m: MemberData, lef: { y: number; z: number }): Check[] {
  const p = properties(m.section);
  const y = instability(lef.y, p.iy, m.timber);
  const z = instability(lef.z, p.iz, m.timber);
  if (y.lambdaRel <= 0.3 && z.lambdaRel <= 0.3) return [];
  const { s, values } = stresses(f, m);
  const [fc, fcv] = strength("fc,0", m.timber.fc0k, m);
  const fm = bendingStrengths(m);
  return ([["6.23", y, "y", false], ["6.24", z, "z", true]] as const).map(([id, axis, name, kmOnY]) => {
    const u = s.axial / (axis.kc * fc) + bendingTerms(s.my, fm.fmy, s.mz, fm.fmz, kmOnY);
    const bend = bendingText(s.my, fm.fmy, s.mz, fm.fmz, kmOnY);
    return {
      id, clause: `6.3.2, eq. (${id})`,
      title: name === "y" ? "Buckling in the truss plane with bending" : "Buckling out of the truss plane with bending",
      formula: `σc,0,d / (kc,${name} fc,0,d) + ${kmOnY ? "km σm,y,d / fm,y,d + σm,z,d / fm,z,d" : "σm,y,d / fm,y,d + km σm,z,d / fm,z,d"} ≤ 1`,
      substituted: `${fmt(s.axial)} / (${fmt(axis.kc)} · ${fmt(fc)})${bend ? ` + ${bend}` : ""} = ${fmt(u)}`,
      values: [
        v("Nc,0,d", -f.N, "kN", "analysis"), ...values, v("σc,0,d", s.axial, "N/mm²"),
        v(`lef,${name}`, lef[name], "mm", "input"), v(`i${name}`, name === "y" ? p.iy : p.iz, "mm"),
        v(`λ${name}`, axis.lambda, "", `lef / i`), v("E0,05", m.timber.E005, "N/mm²", m.timber.source),
        v(`λrel,${name}`, axis.lambdaRel, "", name === "y" ? "eq. (6.21)" : "eq. (6.22)"),
        v("βc", BETA_C, "", "eq. (6.29)"), v(`k${name}`, axis.k, "", name === "y" ? "eq. (6.27)" : "eq. (6.28)"),
        v(`kc,${name}`, axis.kc, "", name === "y" ? "eq. (6.25)" : "eq. (6.26)"),
        ...fcv, ...(f.My || f.Mz ? [...fm.values, v("km", KM, "", "6.1.6(2)")] : []),
      ],
      utilization: u, limit: 1,
    };
  });
}

// 6.3.3, eqs (6.30), (6.32)–(6.35): lateral torsional buckling of a softwood
// rectangular section, with eq. (6.35) when the member is in compression
export function lateralTorsional(f: Forces, m: MemberData, lef: number, lefZ: number): Check {
  const { b, h } = m.section;
  const { s, values } = stresses(f, m);
  const sigmaCrit = (0.78 * b * b * m.timber.E005) / (h * lef);
  const lambdaRelM = Math.sqrt(m.timber.fmk / sigmaCrit);
  const kcrit = lambdaRelM <= 0.75 ? 1 : lambdaRelM <= 1.4 ? 1.56 - 0.75 * lambdaRelM : 1 / lambdaRelM ** 2;
  const fm = bendingStrengths(m);
  const ltb = [
    v("lef", lef, "mm", "input, Table 6.1"), v("σm,crit", sigmaCrit, "N/mm²", "eq. (6.32)"),
    v("λrel,m", lambdaRelM, "", "eq. (6.30)"), v("kcrit", kcrit, "", "eq. (6.34)"), ...fm.values,
  ];
  if (f.N >= 0) {
    const u = s.my / (kcrit * fm.fmy);
    return {
      id: "6.33", clause: "6.3.3, eq. (6.33)", title: "Lateral torsional buckling",
      formula: "σm,d / (kcrit fm,d) ≤ 1",
      substituted: `${fmt(s.my)} / (${fmt(kcrit)} · ${fmt(fm.fmy)}) = ${fmt(u)}`,
      values: [...values, ...ltb], utilization: u, limit: 1,
    };
  }
  const [fc, fcv] = strength("fc,0", m.timber.fc0k, m);
  const z = instability(lefZ, properties(m.section).iz, m.timber);
  const u = (s.my / (kcrit * fm.fmy)) ** 2 + s.axial / (z.kc * fc);
  return {
    id: "6.35", clause: "6.3.3, eq. (6.35)", title: "Lateral torsional buckling with compression",
    formula: "(σm,d / (kcrit fm,d))² + σc,d / (kc,z fc,0,d) ≤ 1",
    substituted: `(${fmt(s.my)} / (${fmt(kcrit)} · ${fmt(fm.fmy)}))² + ${fmt(s.axial)} / (${fmt(z.kc)} · ${fmt(fc)}) = ${fmt(u)}`,
    values: [v("Nc,0,d", -f.N, "kN", "analysis"), ...values, v("σc,0,d", s.axial, "N/mm²"), ...ltb,
      v("lef,z", lefZ, "mm", "input"), v("λrel,z", z.lambdaRel, "", "eq. (6.22)"), v("kc,z", z.kc, "", "eq. (6.26)"), ...fcv],
    utilization: u, limit: 1,
  };
}
