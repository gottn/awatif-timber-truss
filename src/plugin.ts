import { ComponentsType, definePlugin } from "@awatif/components";
import { member } from "./member/template";

export const timberTruss = definePlugin({
  name: "@awatif/timber-truss",
  templates: { [ComponentsType.DESIGN]: { "timber-truss:member": member } },
});
