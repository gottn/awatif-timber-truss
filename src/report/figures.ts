// Inline SVG for the report: the truss elevation and each joint's layout. Members
// over their limit are red, and every figure also writes the numbers it colours.
import { fmt } from "../check";
import type { JointResult, TrussDesign } from "../truss/design";
import { paramsOf } from "../truss/forces";
import type { JointSpec, TrussModel } from "../truss/model";

const INK = "#1b1f24";
const ACCENT = "#1f3b5c";
const FAIL = "#a4231b";
const MUTED = "#8a939c";

export function elevation(model: TrussModel, design: TrussDesign): string {
  const xs = model.points.map((p) => p[0]);
  const zs = model.points.map((p) => p[2]);
  const pad = 0.7;
  const [x0, x1, z0, z1] = [Math.min(...xs) - pad, Math.max(...xs) + pad, Math.min(...zs) - pad, Math.max(...zs) + pad];
  const u = (line: number) => design.members.find((m) => m.lines.includes(line))?.utilization ?? 0;
  const P = (id: number) => model.points[id - 1];
  const lines = model.lines.map(([a, b], i) => {
    const top = model.design.find((d) => d.geometry.includes(i + 1))?.name ?? "";
    const width = top.startsWith("web") ? 0.035 : 0.06;
    return `<line x1="${P(a)[0]}" y1="${-P(a)[2]}" x2="${P(b)[0]}" y2="${-P(b)[2]}" stroke="${u(i + 1) > 1 ? FAIL : ACCENT}" stroke-width="${width}" stroke-linecap="round"/>`;
  });
  // each member's utilisation at its middle, lifted off the line on its upper side, with a white halo
  const labels = design.members.map((m) => {
    const a = P(model.lines[m.lines[0] - 1][0]);
    const c = P(model.lines[m.lines[m.lines.length - 1] - 1][1]);
    const [dx, dz] = [c[0] - a[0], c[2] - a[2]];
    const len = Math.hypot(dx, dz);
    const up = dx / len >= 0 ? [-dz / len, dx / len] : [dz / len, -dx / len];
    const off = m.name.startsWith("web") ? 0.1 : 0.16;
    const [mx, mz] = [(a[0] + c[0]) / 2 + up[0] * off, (a[2] + c[2]) / 2 + up[1] * off];
    return `<text x="${mx}" y="${-mz + 0.06}" font-size="0.19" text-anchor="middle" fill="${m.utilization > 1 ? FAIL : INK}" stroke="#fff" stroke-width="0.07" paint-order="stroke">${m.utilization.toFixed(2)}</text>`;
  });
  const joints = new Set(model.truss.joints.map((j) => j.point));
  const points = model.points.map(([x, , z], i) => {
    const id = i + 1;
    const mark = joints.has(id)
      ? `<rect x="${x - 0.11}" y="${-z - 0.11}" width="0.22" height="0.22" fill="#fff" stroke="${INK}" stroke-width="0.02"/>`
      : `<circle cx="${x}" cy="${-z}" r="0.09" fill="#fff" stroke="${INK}" stroke-width="0.02"/>`;
    return `${mark}<text x="${x}" y="${-z + 0.05}" font-size="0.13" text-anchor="middle" fill="${INK}">${id}</text>`;
  });
  const supports = model.supports.flatMap((s) =>
    s.geometry.map((id) => {
      const [x, , z] = P(id);
      const roller = (s.params as { type?: string }).type?.includes("roller");
      return `<path d="M${x} ${-z + 0.1} l-0.2 0.32 h0.4 z" fill="none" stroke="${INK}" stroke-width="0.02"/>${roller ? `<line x1="${x - 0.24}" y1="${-z + 0.5}" x2="${x + 0.24}" y2="${-z + 0.5}" stroke="${INK}" stroke-width="0.02"/>` : ""}`;
    }),
  );
  const L = Math.max(...xs) - Math.min(...xs);
  const dim = `<text x="${(x0 + x1) / 2}" y="${-z0 + 0.05}" font-size="0.18" text-anchor="middle" fill="${MUTED}">span ${fmt(L)} m · height ${fmt(Math.max(...zs) - Math.min(...zs))} m · points numbered, ■ = joint checked, member utilisations in black or red</text>`;
  return `<svg viewBox="${x0} ${-z1} ${x1 - x0} ${z1 - z0 + 0.3}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Truss elevation">${lines.join("")}${supports.join("")}${points.join("")}${labels.join("")}${dim}</svg>`;
}

// A joint in mm: each member as a band of its depth along its axis, the
// fasteners numbered as in the force tables, red where they exceed their capacity
export function jointFigure(model: TrussModel, spec: JointSpec, result: JointResult): string {
  const [px, , pz] = model.points[spec.point - 1];
  const origin = [px * 1e3, pz * 1e3];
  const bands: string[] = []; // drawn first, so no member hides another's fasteners
  const shapes: string[] = [];
  const all: number[][] = [];
  spec.groups.forEach((g, gi) => {
    const [a, b] = model.lines[g.lines[0] - 1];
    const far = model.points[(a === spec.point ? b : a) - 1];
    const angle = Math.atan2(far[2] - pz, far[0] - px);
    const [ux, uz] = [Math.cos(angle), Math.sin(angle)];
    const h = paramsOf(model, g.lines[0]).h;
    const xsLocal = g.fasteners.map((f) => f[0]);
    const from = g.lines.length > 1 ? Math.min(...xsLocal) - 60 : 0;
    const to = Math.max(...xsLocal) + 60;
    const at = (x: number, y: number) => [origin[0] + x * ux - y * uz, origin[1] + x * uz + y * ux];
    const corners = [at(from, -h / 2), at(to, -h / 2), at(to, h / 2), at(from, h / 2)];
    all.push(...corners);
    bands.push(`<polygon points="${corners.map(([x, z]) => `${x},${-z}`).join(" ")}" fill="#f3f5f7" fill-opacity="0.85" stroke="${MUTED}" stroke-width="1.2"/>`);
    const forces = result.design.groups[gi].fasteners;
    const r = Math.max(3, (spec.kind === "bolted-steel" ? spec.bolt.d : spec.nail.d) / 2);
    g.fasteners.forEach(([x, y], k) => {
      const [cx, cz] = at(x, y);
      const over = forces[k].utilization > 1;
      shapes.push(`<circle cx="${cx}" cy="${-cz}" r="${r}" fill="${over ? FAIL : ACCENT}"/>`);
      shapes.push(`<text x="${cx}" y="${-cz - r - 1.5}" font-size="${Math.max(6, r * 1.6)}" text-anchor="middle" fill="${INK}">${k + 1}</text>`);
    });
    const [lx, lz] = at(to + 15, 0);
    shapes.push(`<text x="${lx}" y="${-lz}" font-size="12" fill="${INK}">${g.name}</text>`);
  });
  const xs = all.map((p) => p[0]);
  const zs = all.map((p) => p[1]);
  const pad = 70;
  const [x0, x1, z0, z1] = [Math.min(...xs) - pad, Math.max(...xs) + pad * 2, Math.min(...zs) - pad, Math.max(...zs) + pad];
  const cross = `<path d="M${origin[0] - 8} ${-origin[1]} h16 M${origin[0]} ${-origin[1] - 8} v16" stroke="${INK}" stroke-width="1.5"/>`;
  return `<svg viewBox="${x0} ${-z1} ${x1 - x0} ${z1 - z0}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Joint ${spec.name}">${bands.join("")}${shapes.join("")}${cross}</svg>`;
}
