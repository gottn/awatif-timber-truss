import { html } from "lit-html";
import type { DesignTemplate } from "@awatif/components";
import { type Basis, recommended } from "../basis";
import type { Check } from "../check";
import { type Duration, type ServiceClass, kmodSolid } from "../factors";
import { checkMember, stationsOf, type Member } from "./design";
import { type Timber, timber } from "./materials";

export type MemberParams = {
  b: number; // width, mm
  h: number; // depth in the truss plane, mm
  material: string | Timber; // an EN 338 class, or explicit values
  serviceClass: ServiceClass;
  // Core runs getDesign for one load selection without saying which, so the
  // duration is a parameter; permanent gives the lowest kmod. designTruss sets
  // it from each combination.
  loadDuration: Duration;
  lengths?: { y?: number; z?: number; lateral?: number }; // effective lengths, m; default the member length
  nodeLoaded?: boolean; // 9.2.1(1)
  basis?: Basis;
};

export type MemberDesign = { utilization: number; governing: string; checks: Check[] };

export function memberOf(p: MemberParams, length: number): Member {
  const basis = p.basis ?? recommended;
  return {
    section: { b: p.b, h: p.h },
    timber: timber(p.material),
    factors: { kmod: kmodSolid(p.serviceClass, p.loadDuration), gammaM: basis.gammaM.timber },
    kcr: basis.kcr,
    lengths: { y: p.lengths?.y ?? length, z: p.lengths?.z ?? length, lateral: p.lengths?.lateral ?? length },
    nodeLoaded: p.nodeLoaded ?? false,
  };
}

export const governing = (checks: Check[]): MemberDesign => {
  const worst = checks.reduce<Check | undefined>(
    (a, c) => (!a || c.utilization / c.limit > a.utilization / a.limit ? c : a),
    undefined,
  );
  return { utilization: worst ? worst.utilization / worst.limit : 0, governing: worst?.id ?? "", checks };
};

export const member: DesignTemplate<MemberParams, MemberDesign> = {
  name: "Timber truss member (EN 1995-1-1)",
  geometryKind: "line",
  defaultParams: { b: 50, h: 150, material: "C24", serviceClass: 1, loadDuration: "permanent" },

  getParamsTemplate: ({ params }) => {
    const t = timber(params.val.material);
    return html`<p>${t.name} ${params.val.b} × ${params.val.h} mm, service class ${params.val.serviceClass}</p>`;
  },

  getElementsProps: ({ params }) => elementProps(params),

  getDesign: ({ params, lineElementForces, length }) =>
    governing(checkMember(memberOf(params, length), stationsOf(lineElementForces, length))),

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
export function elementProps({ b, h, material }: Pick<MemberParams, "b" | "h" | "material">) {
  const t = timber(material);
  const w = b / 1000;
  const d = h / 1000;
  const thin = Math.min(w, d);
  const wide = Math.max(w, d);
  return {
    elasticity: t.E0mean * 1e3,
    shearModulus: t.Gmean * 1e3,
    area: w * d,
    momentInertiaY: (w * d ** 3) / 12,
    momentInertiaZ: (d * w ** 3) / 12,
    torsionalConstant: (1 / 3) * (1 - (0.63 * thin) / wide) * thin ** 3 * wide, // Roark, rectangle
  };
}
