// The report's styles: A4 calculation sheets laid out Ref. | Calculation | Output.
// Status is always a mark and a word, never colour alone.

// A CSS string for the page header and footer. They carry model text (the
// project title), so nothing in it may close the <style> element.
const css = (s: string) => `"${s.replace(/[\\"<>&\n\r]/g, (c) => `\\${c.charCodeAt(0).toString(16)} `)}"`;

export const style = (header: { left: string; right: string; footer: string }) => `
@page {
  size: A4;
  margin: 20mm 14mm 16mm;
  @top-left { content: ${css(header.left)}; font: 7.5pt system-ui, sans-serif; color: #555; }
  @top-right { content: ${css(header.right)}; font: 7.5pt system-ui, sans-serif; color: #555; }
  @bottom-left { content: ${css(header.footer)}; font: 7pt system-ui, sans-serif; color: #777; }
  @bottom-right { content: "Page " counter(page) " of " counter(pages); font: 7.5pt system-ui, sans-serif; color: #555; }
}
:root { --ink: #1b1f24; --muted: #5b6570; --rule: #c9ced4; --soft: #f3f5f7; --accent: #1f3b5c; --pass: #1d6b3a; --fail: #a4231b; --note: #8a5a00; }
* { box-sizing: border-box; }
body { margin: 0; background: #e9ecef; color: var(--ink); font: 9pt/1.4 system-ui, -apple-system, "Segoe UI", sans-serif; }
.sheet { background: #fff; width: 210mm; margin: 8mm auto; padding: 14mm 14mm 16mm; box-shadow: 0 1px 3px rgba(0,0,0,.15); }
@media print {
  body { background: none; }
  .sheet { width: auto; margin: 0; padding: 0; box-shadow: none; break-before: page; }
  .sheet:first-of-type { break-before: auto; }
  .block, .figure, tr { break-inside: avoid; }
}
h1 { font-size: 16pt; margin: 0 0 2mm; color: var(--accent); }
h2 { font-size: 12pt; margin: 0 0 3mm; padding-bottom: 1.5mm; border-bottom: 1.5pt solid var(--accent); color: var(--accent); }
h3 { font-size: 10pt; margin: 5mm 0 2mm; }
p { margin: 0 0 2mm; }
.muted { color: var(--muted); }
table { width: 100%; border-collapse: collapse; margin: 0 0 3mm; }
th, td { text-align: left; vertical-align: top; padding: 1mm 1.5mm; border-bottom: 0.5pt solid var(--rule); }
th { background: var(--soft); font-weight: 600; }
td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.titleblock td { border: 0.5pt solid var(--rule); width: 25%; }
.titleblock .label { display: block; font-size: 7pt; color: var(--muted); text-transform: uppercase; letter-spacing: .04em; }
.verdict { border: 1.5pt solid; padding: 3mm 4mm; margin: 4mm 0; font-size: 11pt; }
.verdict.fail { border-color: var(--fail); } .verdict.pass { border-color: var(--pass); }
.status { font-weight: 600; white-space: nowrap; }
.status.pass { color: var(--pass); } .status.fail { color: var(--fail); } .status.note { color: var(--note); }
.bar { display: inline-block; width: 28mm; height: 2.4mm; background: var(--soft); border: 0.5pt solid var(--rule); vertical-align: middle; position: relative; }
.bar i { position: absolute; left: 0; top: 0; bottom: 0; background: var(--accent); }
.bar i.over { background: var(--fail); }
.bar b { position: absolute; left: calc(100% / 1.5); top: -0.8mm; bottom: -0.8mm; border-left: 0.75pt solid var(--ink); }
.block { margin: 0 0 3mm; border: 0.5pt solid var(--rule); font-size: 8.5pt; }
.block table { margin: 0; }
.block td { border-bottom: 0.25pt solid #e2e5e9; padding: 0.45mm 1.5mm; }
.block .ref { width: 24%; color: var(--muted); font-size: 8pt; }
.block .out { width: 22%; text-align: right; }
.block tr.head td { background: var(--soft); font-weight: 600; border-bottom: 0.5pt solid var(--rule); }
.block tr.formula td { font-style: italic; }
.block tr.result td { border-top: 0.5pt solid var(--rule); font-weight: 600; }
.figure { margin: 2mm 0 4mm; text-align: center; }
.figure svg { max-width: 100%; height: auto; }
.figure .caption { font-size: 8pt; color: var(--muted); margin-top: 1mm; }
ul.items { margin: 0 0 3mm; padding-left: 5mm; }
ul.check { list-style: none; padding-left: 0; }
ul.check li::before { content: "☐  "; }
.sign td { height: 14mm; border: 0.5pt solid var(--rule); }
.nowrap { white-space: nowrap; }
.mono { font-family: ui-monospace, "SF Mono", Menlo, monospace; font-size: 8pt; word-break: break-all; }
`;
