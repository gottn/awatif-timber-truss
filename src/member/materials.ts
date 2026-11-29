// EN 338:2016 Table 1, softwood strength classes, laid out as the standard
// prints it so it can be checked line by line (checked against DS/EN 338:2016
// on 29 Nov 2026). Strengths and stiffness in N/mm² (the standard gives
// stiffness in kN/mm²), density in kg/m³.
const CLASSES = ["C14", "C16", "C18", "C20", "C22", "C24", "C27", "C30", "C35", "C40", "C45", "C50"];
// prettier-ignore
const TABLE_1 = {
  fmk:     [14,   16,   18,   20,   22,    24,    27,    30,    35,    40,    45,    50],
  ft0k:    [7.2,  8.5,  10,   11.5, 13,    14.5,  16.5,  19,    22.5,  26,    30,    33.5],
  ft90k:   [0.4,  0.4,  0.4,  0.4,  0.4,   0.4,   0.4,   0.4,   0.4,   0.4,   0.4,   0.4],
  fc0k:    [16,   17,   18,   19,   20,    21,    22,    24,    25,    27,    29,    30],
  fc90k:   [2.0,  2.2,  2.2,  2.3,  2.4,   2.5,   2.5,   2.7,   2.7,   2.8,   2.9,   3.0],
  fvk:     [3.0,  3.2,  3.4,  3.6,  3.8,   4.0,   4.0,   4.0,   4.0,   4.0,   4.0,   4.0],
  E0mean:  [7000, 8000, 9000, 9500, 10000, 11000, 11500, 12000, 13000, 14000, 15000, 16000],
  E005:    [4700, 5400, 6000, 6400, 6700,  7400,  7700,  8000,  8700,  9400,  10100, 10700],
  E90mean: [230,  270,  300,  320,  330,   370,   380,   400,   430,   470,   500,   530],
  Gmean:   [440,  500,  560,  590,  630,   690,   720,   750,   810,   880,   940,   1000],
  rhok:    [290,  310,  320,  330,  340,   350,   360,   380,   390,   400,   410,   430],
  rhomean: [350,  370,  380,  400,  410,   420,   430,   460,   470,   480,   490,   520],
};

export type Timber = { name: string; source: string } & Record<keyof typeof TABLE_1, number>;

export const EN338: Record<string, Timber> = Object.fromEntries(
  CLASSES.map((name, i) => {
    const row = Object.fromEntries(Object.entries(TABLE_1).map(([key, column]) => [key, column[i]]));
    return [name, { name, source: "EN 338:2016 Table 1", ...row } as Timber];
  }),
);

// A class name, or explicit values (a product's declared values, or a worked example's)
export function timber(material: string | Timber): Timber {
  if (typeof material !== "string") return material;
  const found = EN338[material];
  if (!found) throw new Error(`Unknown strength class "${material}"; EN 338 classes are ${CLASSES.join(", ")}`);
  return found;
}
