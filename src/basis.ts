// The nationally determined parameters the checks use. The report prints every one.
export type Basis = {
  name: string;
  gammaM: number; // solid timber, Table 2.3
  kcr: number; // shear crack factor, 6.1.7(2)
};

export const recommended: Basis = {
  name: "EN 1995-1-1 recommended values",
  gammaM: 1.3,
  kcr: 0.67,
};
