// A check as the report prints it: the clause, the formula, the numbers put
// into it, and the result. Every check function returns one of these.
export type Value = { symbol: string; value: number; unit: string; ref?: string };

export type Check = {
  id: string; // the equation, e.g. "6.17"
  clause: string; // "6.2.3, eq. (6.17)"
  title: string;
  formula: string; // symbolic
  substituted: string; // the same with numbers
  values: Value[]; // inputs and intermediates, in print order
  utilization: number; // passes when ≤ limit
  limit: number; // 1, or lower where a rule says so (9.2.1(1): 0.9)
  at?: string; // where along the member
  combination?: string; // the load combination it governs in
};

// Four significant figures, as a calc sheet prints them.
export const fmt = (x: number) =>
  Math.abs(x) >= 1e4 ? x.toFixed(0) : String(Number(x.toPrecision(4)));

export const v = (symbol: string, value: number, unit = "", ref?: string): Value => ({
  symbol,
  value,
  unit,
  ref,
});
