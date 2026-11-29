// A truss as core's model plus what this tool designs it with. Core reads the
// model fields and ignores `truss`.
import type { LineElementForces, Plugin } from "@awatif/components";
import type { Basis } from "../basis";
import type { Actions, Combination, LoadCase } from "../combinations";
import type { ServiceClass } from "../factors";
import type { Bolt, Nail, Plywood } from "../joints/joint";
import type { Vec } from "../joints/plate";

// shortcut: a local copy of the part of core's model (templates/data-model.ts) a truss uses; import it once core exports it.
export type Entry = { name: string; templateId: string; geometry: number[]; params?: Record<string, unknown>; loadCase?: string };
export type Model = {
  points: [number, number, number][]; // m; z is up, the truss lies in the xz plane
  lines: [number, number][];
  loadCases: string[];
  loadCombinations: { name: string; factors: Record<string, number> }[];
  supports: Entry[];
  releases: Entry[];
  loads: Entry[];
  mesh: Entry[];
  design: Entry[];
  plugins: Plugin[];
};

// A fastener group: the member it sits in (one line where the member ends at the
// joint, two where a chord runs through), its layout from the joint point along
// the member, and whether it balances the plate instead of taking its member's force.
export type GroupSpec = { name: string; lines: number[]; balance?: boolean; fasteners: Vec[]; plateEdge?: number };
export type JointSpec = { name: string; point: number; groups: GroupSpec[] } & (
  | { kind: "nailed-plywood"; plywood: Plywood & { rhomean: number }; nail: Nail }
  | { kind: "bolted-steel"; plate: { t: number }; bolt: Bolt & { clearance?: number } }
);
// A member bearing on a support (6.1.5); lengths in mm
export type BearingSpec = {
  name: string;
  point: number;
  line: number;
  length: number; // contact length
  ends: [number, number]; // from each edge of the contact to the member's end or half way to the next bearing
  support: "discrete" | "continuous";
  l1: number; // clear distance to the next bearing
};
export type MemberSpec = { name: string; lines: number[] };

export type Truss = {
  description: string; // one line, e.g. "Fink truss, 9.6 m span, 18° pitch, at 1.2 m centres"
  inputs?: { pitch: number; spacing: number; loads: { roof: number; ceiling: number; snow?: { load: number } } }; // what the generator was given
  span: number; // m
  serviceClass: ServiceClass;
  basis: Basis;
  actions: Actions;
  cases: LoadCase[];
  combinations: Combination[];
  members: MemberSpec[];
  joints: JointSpec[];
  bearings: BearingSpec[];
  deflection: number[]; // points whose deflection is checked; each has a load case `unit <point>`
};
export type TrussModel = Model & { truss: Truss };

// The part of core's engine results the design reads
export type Analysis = {
  nodes: number[][];
  elements: number[][];
  geometryMapping: { pointToNodes: Map<number, number[]>; lineToElements: Map<number, number[]> };
  internalForces: Map<number, LineElementForces["elementForces"][number]>;
  displacements: number[]; // m: ux, uy, uz per node
  reactions: number[][]; // kN, kNm: Fx, Fy, Fz, Mx, My, Mz per node
};
export type Analyze = (load: string) => Promise<Analysis>;
