# Worked example: a 9.6 m Fink roof truss

A Fink roof truss designed with this tool to EN 1995-1-1, with EN 1990's recommended factors. [model.ts](model.ts) is the model. [expected.json](expected.json) holds the golden values the tests assert, each from an independent hand calculation.

- **Truss:** span 9.6 m, pitch 18°, trusses at 1.2 m centres, service class 1.
- **Members:** C24 50 × 150 mm chords, C18 50 × 50 mm webs.
- **Loads:** roof 0.60 kN/m² on the roof surface, ceiling 0.30 kN/m² on plan, snow 1.08 kN/m² on plan; self-weight is included in the roof and ceiling loads. Snow is medium-term, with the Nordic ψ values of EN 1990 Table A1.1.
- **Joints:** a bottom chord splice with 12 mm F30 plywood gussets and 2.65 × 40 mm nails, and a heel with 8 mm steel gussets and M14 bolts.

```ts
import { createEngine } from "awatif/plugin/skills/awatif-model/scripts/engine";
import { designTruss } from "@awatif/timber-truss";
import model from "./model";

const engine = await createEngine(model);
const analyze = async (name: string) => {
  if (engine.getAll().activeLoad === name) return engine.getAll();
  const next = engine.next();
  engine.setActiveLoad(name);
  return next;
};
const design = await designTruss(model, analyze);
```

## Results

Utilisations under ULS 1.35 G + 1.5 S, which governs everywhere:

| Item | Utilisation | Governing check |
| --- | --- | --- |
| Top chords 1-2, 4-5 | 1.18 | eq. (6.23), buckling in the truss plane with bending, at node 2 |
| Top chords 2-3, 3-4 | 1.12 | eq. (6.23) |
| Bottom chords 1-7, 6-5 | 0.78 | eq. (6.17) |
| Bottom chord 7-6 | 0.52 | eq. (6.17) |
| Webs 7-2, 6-4 | 0.72 | eq. (6.23) |
| Webs 7-3, 6-3 | 0.60 | eq. (6.1) |
| Bottom chord splice | 1.32 | loaded end distance 30 mm, Table 8.2 needs 39.75 mm; nails 1.19 |
| Heel | 2.23 | bolts in the top chord |
| Bearing at each heel | 1.10 | eq. (6.3), on the assumed 100 mm |
| Deflection at point 7 | 0.54 / 0.58 | winst 17.3 mm of L/300; wfin 22.1 mm of L/250 |

The truss as drawn does not pass: the heel, the splice, the top chords and the bearings need changes. The example keeps the failing design, so it shows how the tool reports failures.

## Assumptions

- **Top chord restraint:** roof battens at 600 mm hold the top chord out of its plane.
- **Bearing:** 100 mm at each heel, with no overhang beyond it.
- **Plywood mean density:** 560 kg/m³, used for joint slip.
- **Nail head:** 2d = 5.3 mm. Withdrawal governs the rope effect for any head of at least d, so this changes nothing.
- **Steel plate geometry:** the bolt groups give an eccentricity of 153.54 mm at the heel.

## Not covered here

- Only the splice and the left heel are specified; the other joints are taken as rigid. Their slip is missing from the deflection, and they are not checked.
- The steel plates (EN 1993) are not checked.
