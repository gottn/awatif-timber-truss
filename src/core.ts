// The shapes of core's data that this tool reads or provides, declared here so
// the tool imports nothing: TypeScript matches them to @awatif/components by
// structure (components/data-model.ts and components/design/data-model.ts).

// One mesh element's internal forces at its [start, end]: N compression
// positive, bending sagging negative
export type ElementForces = Record<"N" | "Vy" | "Vz" | "Mx" | "My" | "Mz", [number, number]>;

// The elements of one line, in order along it
export type LineElementForces = { elementIndices: number[]; elementForces: ElementForces[] };

// A design template as core's engine calls it. Core passes more arguments than
// these, and its own UI's optional getParamsTemplate and getReport are left out.
export type DesignTemplate<Params, Design> = {
  name: string;
  geometryKind: "line";
  defaultParams: Params;
  getElementsProps: (args: { params: Params }) => Record<string, number>;
  getDesign: (args: { params: Params; lineElementForces: LineElementForces; length: number }) => Design;
  getSection: (params: Params) => [number, number][];
};
