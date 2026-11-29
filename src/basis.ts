// The nationally determined parameters the checks use. The report prints every one.
export type Basis = {
  name: string;
  gammaM: { timber: number; plywood: number; connection: number }; // Table 2.3
  kcr: number; // shear crack factor, 6.1.7(2)
  deflection: { inst: number; netFin: number }; // limits as span / value, 7.2(2)
};

export const recommended: Basis = {
  name: "EN 1995-1-1 recommended values",
  gammaM: { timber: 1.3, plywood: 1.2, connection: 1.3 },
  kcr: 0.67,
  // Table 7.2 gives ranges (L/300 to L/500 and L/250 to L/350); these are its lenient ends,
  // which the project confirms or tightens
  deflection: { inst: 300, netFin: 250 },
};
