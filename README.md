# @awatif/timber-truss

EN 1995-1-1 design of timber roof trusses for [Awatif](https://github.com/madil4/awatif): members, nailed and bolted gusset joints, and a calculation report ready for sign-off. Listed at [awatif.co/tools](https://awatif.co/tools/).

To use it, clone it into an Awatif project, beside `models/`: `git clone https://github.com/gottn/awatif-timber-truss tools/timber-truss`. It runs from its TypeScript source on the `@awatif/components` of the app that loads it, 3.5.0 or later, the first release with the plugin system. Agents read [USAGE.md](USAGE.md).

```bash
npm install
npm test          # golden tests against a worked example
npm run typecheck # our files only: core ships TypeScript that does not type-check yet
node scripts/report.mjs examples/fink-truss/model.ts out/report.html  # design a model and write its report
```
