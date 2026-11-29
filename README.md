# @awatif/timber-truss

EN 1995-1-1 design of timber roof trusses for [Awatif](https://github.com/madil4/awatif): members, nailed and bolted gusset joints, and a calculation report ready for sign-off. A tool for the Awatif registry at [awatif.co/tools](https://awatif.co/tools/).

Status: not on npm. An engineer adds the tool to an Awatif project with the plugin's add-tool script, which copies these files from a registry-approved commit and checks each file's SHA-256. It runs from its TypeScript source and needs `@awatif/components` 3.5.0, the first release with the plugin system. Agents read [USAGE.md](USAGE.md).

```bash
npm install
npm test          # golden tests against a worked example
npm run typecheck # our files only: core ships TypeScript that does not type-check yet
node scripts/report.mjs examples/fink-truss/model.ts out/report.html  # design a model and write its report
```
