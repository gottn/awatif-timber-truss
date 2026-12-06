# @awatif/timber-truss

EN 1995-1-1 design of timber roof trusses for [Awatif](https://github.com/madil4/awatif): members, nailed and bolted gusset joints, bearings and deflection. Pure TypeScript functions with no dependencies: every check comes back as plain data (clause, formula, values, utilisation) for a report to render. Listed at [awatif.co/tools](https://awatif.co/tools/).

To use it, clone it into an Awatif project, beside `models/`: `git clone https://github.com/gottn/awatif-timber-truss tools/timber-truss`. A model hands core the tool's member template through its `plugins`. [USAGE.md](USAGE.md) shows how, and agents read it.

```bash
npm install       # test tooling only; the tool itself needs nothing
npm test          # golden tests against a worked example
npm run typecheck # our files only: core ships TypeScript that does not type-check yet
```
