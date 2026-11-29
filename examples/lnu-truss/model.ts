// The roof truss of a 2018 university course project (LNU), designed with this
// tool: a 9.6 m Fink truss at 18°, trusses at 1.2 m, service class 1. Where the
// tool's results differ from the project's, see README.md.
import { designAndReport, finkTruss, toolMeta, type CreateEngine, type JointSpec, type TrussModel } from "@awatif/timber-truss";

export const model = finkTruss({
  span: 9.6,
  pitch: 18,
  spacing: 1.2,
  topChord: { b: 50, h: 150, material: "C24" },
  bottomChord: { b: 50, h: 150, material: "C24" },
  webs: { b: 50, h: 50, material: "C18" },
  serviceClass: 1,
  // kN/m²: roof on the roof surface, ceiling and snow on plan; self-weight included
  loads: { roof: 0.6, ceiling: 0.3, snow: { load: 1.08, action: "snow, Nordic", duration: "medium-term" } },
  // the bottom chord splice sits at the contraflexure point, 0.648 m from point 7
  splices: [{ line: 6, at: 0.648 }],
  bearing: { length: 100, overhang: 0 }, // assumed: the project gives no bearing
  restraint: { top: 0.6 }, // assumed: roof battens at 600 mm hold the top chord; the project checks only in-plane buckling
});

// Plywood gussets, 12 mm F30, nailed from both sides: 6 x 5 nails 2.65 x 40 mm in
// each chord, 38 mm along and 25 mm across the grain, starting 30 mm from the joint
const nails: [number, number][] = [[30, -50], [30, -25], [30, 0], [30, 25], [30, 50], [68, -50], [68, -25], [68, 0], [68, 25], [68, 50], [106, -50], [106, -25], [106, 0], [106, 25], [106, 50], [144, -50], [144, -25], [144, 0], [144, 25], [144, 50], [182, -50], [182, -25], [182, 0], [182, 25], [182, 50], [220, -50], [220, -25], [220, 0], [220, 25], [220, 50]];
const splice: JointSpec = {
  name: "bottom chord splice",
  point: 8,
  kind: "nailed-plywood",
  plywood: {
    name: "plywood F30, 12 mm", t: 12, rhok: 493.8, ft0k: 12, fc0k: 12, height: 150,
    rhomean: 560, // assumed: the project gives only the characteristic density
    source: "project p25; F30 per Swedish Wood, Design of timber structures Vol. 2, Table 3.11",
  },
  nail: { d: 2.65, length: 40, fu: 650, head: 5.3 }, // head assumed at 2d
  groups: [
    { name: "left chord", lines: [6], balance: true, fasteners: nails, plateEdge: 25 },
    { name: "right chord", lines: [12], fasteners: nails, plateEdge: 25 },
  ],
};

// Steel gussets, 8 mm, with six M14 bolts in each chord (the project's Table 5 layout)
const heel: JointSpec = {
  name: "heel",
  point: 1,
  kind: "bolted-steel",
  plate: { t: 8 },
  bolt: { d: 14, fu: 400 },
  groups: [
    { name: "top chord", lines: [1], fasteners: [[143.82, 28], [213.82, 28], [283.82, 28], [316.18, -28], [386.18, -28], [456.18, -28]] },
    { name: "bottom chord", lines: [5], balance: true, fasteners: [[426.866, 28], [496.866, 28], [566.866, 28], [426.866, -28], [496.866, -28], [566.866, -28]] },
  ],
};

model.truss.joints.push(splice, heel);

export const project = { title: "Worked example: 9.6 m Fink roof truss", number: "EX-01", revision: "A" };

// What this example assumes beyond the project; the report lists each for approval
export const assumptions = [
  "Roof battens at 600 mm restrain the top chord out of its plane.",
  "Each heel bears on 100 mm, with no overhang beyond the bearing.",
  "The plywood's mean density is 560 kg/m³; the project gives only its characteristic density.",
  "The nails' head diameter is 2d = 5.3 mm.",
  "The steel gusset's bolt groups sit where the project's printed eccentricity, 153.54 mm, places them.",
  "Snow is a medium-term action with the Nordic ψ values of EN 1990 Table A1.1.",
];

// The report, for the live app's Report button and `analyze.mjs --report`. In a
// project, pass the tool.lock.json that add-tool wrote, so the report names the
// tool's repo and commit: toolMeta(lock), with
// `import lock from "../../tools/timber-truss/tool.lock.json"`.
export const report = async (current: TrussModel, host: { createEngine: CreateEngine; core: string }) =>
  (await designAndReport({ ...model, ...current, truss: model.truss }, host.createEngine, {
    project, assumptions, tool: toolMeta(), core: host.core, generated: new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC",
  })).html;

export default model;
