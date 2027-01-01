import test from "node:test";
import { clockTest } from "./emerg2-clock-helper.mjs";

test("EMERG2 r8d clock matrix phone: 12 clock cases, 3 kids, 360/390/430/480 = 144", () => {
  clockTest(["--matrix", "--sizes", "360x780,390x844,430x932,480x854"], ["360x780", "390x844", "430x932", "480x854"]);
});
