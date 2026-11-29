import { html } from "lit-html";
import type { DesignTemplate } from "@awatif/components";

// What the analysis needs from a member. The EC5 checks add strengths in M1.
export type MemberParams = {
  b: number; // width, mm
  h: number; // depth in the truss plane, mm
  E: number; // mean modulus of elasticity parallel to the grain, MPa
  G: number; // mean shear modulus, MPa
};

export const member: DesignTemplate<MemberParams, Record<string, unknown>> = {
  name: "Timber truss member (EN 1995-1-1)",
  geometryKind: "line",
  defaultParams: { b: 50, h: 150, E: 11000, G: 690 }, // C24 mean stiffness

  getParamsTemplate: ({ params }) =>
    html`<p>${params.val.b} × ${params.val.h} mm, E<sub>0,mean</sub> ${params.val.E} MPa</p>`,

  getElementsProps: ({ params }) => elementProps(params),

  getSection: ({ b, h }) => {
    const w = b / 2000;
    const d = h / 2000;
    return [
      [-w, -d],
      [w, -d],
      [w, d],
      [-w, d],
    ];
  },
};

// Core's local z lies in the vertical plane through a member and local y is
// horizontal (lSolver.cpp getTransformationMatrix), so a truss in a vertical
// plane bends about local y: the depth h goes into momentInertiaY. Core 3.2.0's
// timber-member put bh³/12 into momentInertiaZ, the out-of-plane axis. Units: kN, m.
export function elementProps({ b, h, E, G }: MemberParams) {
  const w = b / 1000;
  const d = h / 1000;
  const thin = Math.min(w, d);
  const wide = Math.max(w, d);
  return {
    elasticity: E * 1e3,
    shearModulus: G * 1e3,
    area: w * d,
    momentInertiaY: (w * d ** 3) / 12,
    momentInertiaZ: (d * w ** 3) / 12,
    torsionalConstant: (1 / 3) * (1 - (0.63 * thin) / wide) * thin ** 3 * wide, // Roark, rectangle
  };
}
