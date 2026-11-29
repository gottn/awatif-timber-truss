# @awatif/timber-truss: notes for agents

EN 1995-1-1 design of a timber roof truss in Awatif: every member, the gusset joints you specify, the bearings, and the deflection. It ends in a calculation report for an engineer to check and sign. What it checks and leaves out is in `package.json` under `awatif.covers` and `awatif.refuses`; say both to the engineer before you start.

## Add it

In the project root, beside `models/`, with the Awatif plugin's add-tool script (the `awatif-tools` skill):

```bash
node <awatif-tools skill>/scripts/add-tool.mjs @awatif/timber-truss@<version>
```

It copies this tool's files from the registry-approved commit into `tools/timber-truss/`, checks each file's SHA-256, writes `tools/timber-truss/tool.lock.json` and links the tool. The tool runs from its TypeScript source through the plugin, which supplies `@awatif/components`.

## Ask, never guess

Ask the engineer for each of these. If they don't know a value, stop rather than pick one:
- **Geometry:** span, pitch, truss spacing.
- **Loads:** roof, ceiling and snow loads in kN/m². The tool adds no self-weight, so the roof and ceiling loads must include the truss's own weight: ask whether they do. Snow's load-duration class (medium-term or short-term) and its ψ category from EN 1990 Table A1.1: `"snow, Nordic"` for Finland, Iceland, Norway and Sweden, `"snow, above 1000 m"` for other sites above 1000 m, else `"snow"`.
- **Service class.**
- **Members:** timber class (C14 to C50) and size b × h in mm for the chords and the webs.
- **Restraints:** the spacing that holds the top chord out of plane (battens, purlins).
- **Bearing:** the length at each support.

A sketch rarely gives all of these. List what it shows, then ask for the rest.

## A model

Write `models/<name>/model.ts`. For a Fink (W) truss:

```ts
import lock from "../../tools/timber-truss/tool.lock.json";
import { designAndReport, finkTruss, toolMeta, type CreateEngine, type TrussModel } from "@awatif/timber-truss";

export const model = finkTruss({
  span: 9.6, pitch: 18, spacing: 1.2, serviceClass: 1,         // m, degrees, m
  topChord: { b: 50, h: 150, material: "C24" },                // mm; h lies in the truss plane
  bottomChord: { b: 50, h: 150, material: "C24" },
  webs: { b: 50, h: 50, material: "C18" },
  loads: { roof: 0.6, ceiling: 0.3, snow: { load: 1.08, action: "snow, Nordic", duration: "medium-term" } }, // kN/m²
  restraint: { top: 0.6 },                                     // m between out-of-plane restraints
  bearing: { length: 100, overhang: 0 },                       // mm
});
export const project = { title: "…", number: "…", revision: "A" };
export const assumptions = ["…every value you were not given"];

export const report = async (current: TrussModel, host: { createEngine: CreateEngine; core: string }) =>
  (await designAndReport({ ...model, ...current, truss: model.truss }, host.createEngine, {
    project, assumptions, tool: toolMeta(lock), core: host.core, generated: new Date().toISOString(),
  })).html;

export default model;
```

`finkTruss` numbers the points 1 to 7 and the lines 1 to 11:
- Points: heels 1 and 5, top chord points 2, 3 (the apex) and 4, bottom chord points 7 and 6 at the thirds.
- Lines: top chord 1 to 4, bottom chord 5 to 7, webs 8 to 11.
- `splices: [{ line, at }]` adds a joint point `at` m along a line. Each splice appends one point and one line.

For another truss shape, build the same `TrussModel` by hand: `points`, `lines`, `supports`, `releases`, `loads`, one `design` entry per line with `templateId: "timber-truss:member"`, and the `truss` spec. Follow what `finkTruss` returns. `examples/fink-truss/` is a complete example.

## Joints

The tool checks only the joints you specify. Every other joint is taken as rigid and left unchecked; the report says so, and lists them for approval. Push one `JointSpec` per joint onto `model.truss.joints`:

- `kind`: `"nailed-plywood"`, with `plywood` and `nail`; or `"bolted-steel"`, with `plate` and `bolt`. Plywood needs both its characteristic and its mean density.
- `groups`: one per member at the joint.
  - `lines`: one line where the member ends at the joint, two where a chord runs through.
  - `fasteners`: positions in mm, `x` along the member from the joint point, `y` across it.
  - `balance: true` on exactly one group: the member that takes the rest of the force. That is the bottom chord at a heel, the chord at a web joint, and either side of a splice.

Never invent fastener layouts. Ask for them, or design the members first and say that the joints are still to be designed.

## Run and report

```bash
node <awatif-model skill>/scripts/analyze.mjs models/<name>/model.ts --designs --report models/<name>/report.html
```

The live app (`serve.mjs`) shows a Report button for this model, which opens the same report.

The utilisations that `--designs` prints, and the app's results drawer, come from the member template. It cannot know the load combination, so it takes k_mod for permanent loads and overstates them. Hand over the report's numbers: it designs every combination with its own k_mod.

## Hand over

1. The verdict and the governing item, from sheet 2 of the report.
2. Every failing item, with its check and its utilisation.
3. The items for approval on sheet 11, and the assumptions you made.
4. The report's path.

Report the truss as the engineer gave it, failures included. Suggest changes, but make them only when the engineer asks. Say that the report is not valid until a qualified engineer checks and signs it. Never call a design compliant.
