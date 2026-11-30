// The apps the cloud runs are the ones Imp ships: cloud/src/shipped.json is generated from client/apps and must not fall
// behind them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { shippedApps } from "../scripts/shipped.ts";
import SHIPPED from "../src/shipped.json" with { type: "json" };

test("the cloud's copy of the shipped apps matches client/apps", async () => {
  assert.deepEqual(
    SHIPPED,
    structuredClone(await shippedApps()),
    "run `node cloud/scripts/shipped.ts`"
  );
});
