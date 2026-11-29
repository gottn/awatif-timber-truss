// EN 1990 combinations of characteristic load cases, and the load duration each
// combination sets for kmod: its shortest one (EN 1995-1-1 3.1.3(2)).
import { fmt } from "./check";
import type { Duration } from "./factors";

// EN 1990 Table A1.1: ψ0, ψ1, ψ2
export const PSI = {
  "imposed A": [0.7, 0.5, 0.3], "imposed B": [0.7, 0.5, 0.3], "imposed C": [0.7, 0.7, 0.6],
  "imposed D": [0.7, 0.7, 0.6], "imposed E": [1.0, 0.9, 0.8], "imposed H": [0, 0, 0],
  snow: [0.5, 0.2, 0], // H ≤ 1000 m above sea level
  "snow, Nordic": [0.7, 0.5, 0.2], // Finland, Iceland, Norway, Sweden
  "snow, above 1000 m": [0.7, 0.5, 0.2],
  wind: [0.6, 0.2, 0],
} as const satisfies Record<string, readonly [number, number, number]>;
export type Variable = keyof typeof PSI;

export type LoadCase = { name: string; action: "permanent" | Variable; duration: Duration };

export type Actions = {
  name: string;
  gammaG: { sup: number; inf: number };
  gammaQ: number;
  xi: number; // reduction of unfavourable permanent actions in eq. (6.10b)
  KFI: number; // consequence class factor on unfavourable actions, Annex B
  uls: "6.10" | "6.10a,b";
};

// EN 1990 Table A1.2(B), recommended values, consequence class CC2
export const recommendedActions: Actions = {
  name: "EN 1990 recommended values",
  gammaG: { sup: 1.35, inf: 1.0 },
  gammaQ: 1.5,
  xi: 0.85,
  KFI: 1,
  uls: "6.10",
};

export type Combination = {
  name: string;
  limitState: "ULS" | "SLS characteristic";
  equation: string;
  factors: Record<string, number>; // load case name → factor
  duration: Duration; // the shortest of the cases it holds
  leading?: string;
};

const ORDER: Duration[] = ["permanent", "long-term", "medium-term", "short-term", "instantaneous"];
export const shortest = (durations: Duration[]) =>
  durations.reduce<Duration>((a, d) => (ORDER.indexOf(d) > ORDER.indexOf(a) ? d : a), "permanent");

export const psiOf = (c: LoadCase) => (c.action === "permanent" ? ([1, 1, 1] as const) : PSI[c.action]);

function make(limitState: Combination["limitState"], equation: string, cases: LoadCase[], factors: Record<string, number>, leading?: string): Combination {
  const held = cases.filter((c) => (factors[c.name] ?? 0) > 0);
  const name = `${limitState === "ULS" ? "ULS" : "SLS"} ${held.map((c) => `${fmt(factors[c.name])} ${c.name}`).join(" + ")}`;
  return { name, limitState, equation, factors, duration: shortest(held.map((c) => c.duration)), leading };
}

export function combinations(cases: LoadCase[], a: Actions): Combination[] {
  const G = cases.filter((c) => c.action === "permanent");
  const Q = cases.filter((c) => c.action !== "permanent");
  const permanent = (factor: number) => Object.fromEntries(G.map((c) => [c.name, factor]));
  const accompanying = (lead: LoadCase | undefined) =>
    Object.fromEntries(Q.filter((q) => q !== lead).map((q) => [q.name, a.KFI * a.gammaQ * psiOf(q)[0]]));
  const sup = a.KFI * a.gammaG.sup;
  const uls: Combination[] = [make("ULS", "6.10", cases, permanent(sup))];
  if (a.uls === "6.10") {
    for (const lead of Q)
      uls.push(make("ULS", "6.10", cases, { ...permanent(sup), ...accompanying(lead), [lead.name]: a.KFI * a.gammaQ }, lead.name));
  } else {
    uls.push(make("ULS", "6.10a", cases, { ...permanent(sup), ...accompanying(undefined) }));
    for (const lead of Q)
      uls.push(make("ULS", "6.10b", cases, { ...permanent(a.xi * sup), ...accompanying(lead), [lead.name]: a.KFI * a.gammaQ }, lead.name));
  }
  // wind can lift the roof: permanent actions favourable, the other variable actions left out
  for (const wind of Q.filter((q) => q.action === "wind"))
    uls.push(make("ULS", "6.10, permanent favourable", cases, { ...permanent(a.gammaG.inf), [wind.name]: a.KFI * a.gammaQ }, wind.name));
  // eq. (6.14b), for the instantaneous deflection; the final one follows EN 1995-1-1 2.2.3(5)
  const sls = (Q.length ? Q : [undefined]).map((lead) =>
    make("SLS characteristic", "6.14b", cases, {
      ...permanent(1),
      ...Object.fromEntries(Q.filter((q) => q !== lead).map((q) => [q.name, psiOf(q)[0]])),
      ...(lead ? { [lead.name]: 1 } : {}),
    }, lead?.name),
  );
  return [...dedupe(uls), ...sls];
}

const dedupe = (list: Combination[]) => list.filter((c, i) => list.findIndex((d) => d.name === c.name) === i);
