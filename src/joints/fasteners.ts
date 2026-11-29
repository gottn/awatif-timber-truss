// EN 1995-1-1 capacities of single fasteners: embedment, yield moment,
// withdrawal, the Johansen expressions, effective numbers and minimum spacings.
// N and mm; densities in kg/m³; angles in degrees.
const rad = (deg: number) => (deg * Math.PI) / 180;

// Smooth round nails without predrilled holes, d ≤ 8 mm
export const fhNailTimber = (rhok: number, d: number) => 0.082 * rhok * d ** -0.3; // 8.3.1.1(5), eq. (8.15)
export const fhNailPlywood = (rhok: number, d: number) => 0.11 * rhok * d ** -0.3; // 8.3.1.3(3), eq. (8.20)
export const yieldMomentNail = (fu: number, d: number) => 0.3 * fu * d ** 2.6; // eq. (8.14), round nails

// Bolts in softwood, d ≤ 30 mm
export const fh0Bolt = (rhok: number, d: number) => 0.082 * (1 - 0.01 * d) * rhok; // eq. (8.32)
export const k90Softwood = (d: number) => 1.35 + 0.015 * d; // eq. (8.33)
export const fhAngle = (fh0: number, k90: number, alpha: number) =>
  fh0 / (k90 * Math.sin(rad(alpha)) ** 2 + Math.cos(rad(alpha)) ** 2); // eq. (8.31)
export const yieldMomentBolt = (fu: number, d: number) => 0.3 * fu * d ** 2.6; // eq. (8.30)

// 8.3.2, smooth nails: withdrawal from the pointside member, pull-through of the head
export function withdrawalSmoothNail(p: { d: number; head: number; tpen: number; rhoPoint: number; rhoHead: number }) {
  // 8.3.2(7): reduced below 12d of penetration, nothing at 8d or less
  const factor = p.tpen >= 12 * p.d ? 1 : Math.max(0, p.tpen / (4 * p.d) - 2);
  const faxk = 20e-6 * p.rhoPoint ** 2 * factor; // eq. (8.25)
  const fheadk = 70e-6 * p.rhoHead ** 2; // eq. (8.26)
  const Fax = Math.min(faxk * p.d * p.tpen, fheadk * p.head ** 2); // eq. (8.23)
  return { factor, faxk, fheadk, Fax };
}

// 8.2.2(2): the rope effect, Fax,Rk/4, capped at a share of the Johansen part
const rope = (part: number, Fax: number, cap: number) => part + Math.min(Fax / 4, cap * part);

// 8.2.2, eq. (8.6): timber or panel (1, headside) to timber (2, pointside) in single shear, per shear plane
export function singleShear(p: { fh1: number; fh2: number; t1: number; t2: number; d: number; My: number; Fax: number; ropeCap: number }) {
  const { fh1, fh2, t1, t2, d, My, Fax, ropeCap } = p;
  const b = fh2 / fh1; // eq. (8.8)
  const r = t2 / t1;
  const johansen = {
    a: fh1 * t1 * d,
    b: fh2 * t2 * d,
    c: ((fh1 * t1 * d) / (1 + b)) * (Math.sqrt(b + 2 * b * b * (1 + r + r * r) + b ** 3 * r * r) - b * (1 + r)),
    d: 1.05 * ((fh1 * t1 * d) / (2 + b)) * (Math.sqrt(2 * b * (1 + b) + (4 * b * (2 + b) * My) / (fh1 * d * t1 * t1)) - b),
    e: 1.05 * ((fh1 * t2 * d) / (1 + 2 * b)) * (Math.sqrt(2 * b * b * (1 + b) + (4 * b * (1 + 2 * b) * My) / (fh1 * d * t2 * t2)) - b),
    f: 1.15 * Math.sqrt((2 * b) / (1 + b)) * Math.sqrt(2 * My * fh1 * d),
  };
  const modes = { ...johansen, c: rope(johansen.c, Fax, ropeCap), d: rope(johansen.d, Fax, ropeCap), e: rope(johansen.e, Fax, ropeCap), f: rope(johansen.f, Fax, ropeCap) };
  return { beta: b, johansen, ...governingMode(modes) };
}

// 8.2.3, eqs (8.12) and (8.13): steel plates of thickness t as the outer members of a double shear
// connection, per shear plane; between 0.5d and d the capacity is interpolated (8.2.3(1))
export function steelOuterPlates(p: { fh2: number; t2: number; d: number; My: number; Fax: number; ropeCap: number; t: number }) {
  const { fh2, t2, d, My, Fax, ropeCap, t } = p;
  const modes = {
    j: 0.5 * fh2 * t2 * d,
    k: rope(1.15 * Math.sqrt(2 * My * fh2 * d), Fax, ropeCap),
    l: 0.5 * fh2 * t2 * d,
    m: rope(2.3 * Math.sqrt(My * fh2 * d), Fax, ropeCap),
  };
  const thin = Math.min(modes.j, modes.k);
  const thick = Math.min(modes.l, modes.m);
  const weight = Math.min(1, Math.max(0, (t - 0.5 * d) / (0.5 * d)));
  const FvRk = thin + weight * (thick - thin);
  const mode = weight === 0 ? (modes.j <= modes.k ? "j" : "k") : weight === 1 ? (modes.l <= modes.m ? "l" : "m") : "interpolated";
  return { modes, thin, thick, weight, FvRk, mode };
}

function governingMode<K extends string>(modes: Record<K, number>) {
  const mode = (Object.keys(modes) as K[]).reduce((a, k) => (modes[k] < modes[a] ? k : a));
  return { modes, mode, FvRk: modes[mode] };
}

// Table 8.1 with linear interpolation, nails without predrilling: kef = 1 from 14d, 0.85 at 10d, 0.7 at 7d
export function kefNails(a1: number, d: number) {
  const s = a1 / d;
  if (s >= 14) return 1;
  if (s >= 10) return 0.85 + ((s - 10) / 4) * 0.15;
  return 0.7 + (Math.max(s, 7) - 7) * 0.05; // below 7d the spacing check fails
}
export const nefNails = (n: number, a1: number, d: number) => n ** kefNails(a1, d); // 8.3.1.1(8), eq. (8.17)
export const nefBolts = (n: number, a1: number, d: number) => Math.min(n, n ** 0.9 * (a1 / (13 * d)) ** 0.25); // eq. (8.34)

// Minimum spacings and distances. alpha: angle between the force and the grain (0-90);
// the end and edge values are for a loaded (t) or unloaded (c) end and edge.
export function nailMinimums(d: number, rhok: number, alpha: number) {
  if (rhok > 500) throw new Error(`ρk ${rhok} kg/m³ needs predrilled nails (8.3.1.2(2)), which this tool does not cover`);
  const c = Math.abs(Math.cos(rad(alpha)));
  const s = Math.abs(Math.sin(rad(alpha)));
  const light = rhok <= 420; // Table 8.2 columns
  return {
    a1: (light ? (d < 5 ? 5 + 5 * c : 5 + 7 * c) : 7 + 8 * c) * d,
    a2: (light ? 5 : 7) * d,
    a3t: ((light ? 10 : 15) + 5 * c) * d,
    a3c: (light ? 10 : 15) * d,
    a4t: ((light ? 5 : 7) + (d < 5 ? 2 : 5) * s) * d,
    a4c: (light ? 5 : 7) * d,
  };
}

// Table 8.4. alphaEnd: angle between the force and the direction to the member end (0-180),
// so an unloaded end is 90-180.
export function boltMinimums(d: number, alpha: number, alphaEnd: number) {
  const c = Math.abs(Math.cos(rad(alpha)));
  const s = Math.abs(Math.sin(rad(alpha)));
  return {
    a1: (4 + c) * d,
    a2: 4 * d,
    a3t: Math.max(7 * d, 80),
    a3c: alphaEnd < 150 ? Math.max(1 + 6 * Math.sin(rad(alphaEnd)), 4) * d : 4 * d,
    a4t: Math.max((2 + 2 * s) * d, 3 * d),
    a4c: 3 * d,
  };
}
