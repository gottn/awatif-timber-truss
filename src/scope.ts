// What the tool checks and what it leaves out: agents say both to the engineer
// before they start, and the report lists what it leaves out.
export const COVERS = [
  "Solid softwood C14 to C50 (EN 338:2016), rectangular sections, service classes 1 to 3",
  "Truss members: tension, compression, bearing, bending, shear and combined actions (6.1, 6.2)",
  "Member stability: flexural buckling (6.3.2) and lateral torsional buckling (6.3.3)",
  "Truss rules 9.2.1: effective lengths, the 0.9 limit for node-loaded trusses, the joint force F_r,d",
  "Plywood gusset joints with smooth nails (8.2.2, 8.3.1, 8.3.2, Table 8.2)",
  "Steel gusset joints with bolts, steel plates as outer members (8.2.3, 8.5.1, Table 8.4)",
  "Eccentric joints by the elastic rigid-plate method; splitting (8.1.4)",
  "EN 1990 ULS and SLS combinations of given characteristic load cases; k_mod by the shortest duration (3.1.3(2))",
  "SLS truss deflection with joint slip (2.2.3, 7.1, 7.2)"
];

export const REFUSES = [
  "Load derivation (EN 1991 snow, wind and imposed loads): loads are characteristic inputs",
  "Glulam, LVL, CLT and hardwoods; non-rectangular sections",
  "Punched metal plates, screws, dowels, split rings and toothed connectors",
  "Steel plate design to EN 1993 (bearing, net section, buckling)",
  "Block shear and plug shear (Annex A)",
  "Notches and holes",
  "Simplified truss analysis (5.4.3, 9.2.1(4) and (5))",
  "Fire (EN 1995-1-2), vibration and bracing design (9.2.5)",
  "Joint slip in the ULS force distribution; second-order effects",
  "National annexes other than those listed"
];
