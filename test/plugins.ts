// What a model adds so core finds this tool's member template. The tool imports
// nothing from core, so the model (here, the test) wraps it with core's ComponentsType.
import { ComponentsType } from "@awatif/components";
import { member } from "../src";

export const plugins = [{ name: "@awatif/timber-truss", templates: { [ComponentsType.DESIGN]: { "timber-truss:member": member } } }];
