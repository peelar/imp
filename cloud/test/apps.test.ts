// The apps the cloud runs are the ones Imp ships, and the imp builds apps there from the same guide: cloud/src/shipped.json
// and cloud/src/guide.json are generated from the repository and must not fall behind it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { shippedApps, studioGuide } from "../scripts/shipped.ts";
import GUIDE from "../src/guide.json" with { type: "json" };
import SHIPPED from "../src/shipped.json" with { type: "json" };

const RUN = "run `node cloud/scripts/shipped.ts`";

test("the cloud's copy of the shipped apps matches client/apps", async () => {
  assert.deepEqual(SHIPPED, structuredClone(await shippedApps()), RUN);
});

test("the cloud's copy of the studio's guide matches host/src/studio/guide and sdk/", () => {
  assert.deepEqual(GUIDE, structuredClone(studioGuide()), RUN);
});
