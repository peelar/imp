// What an app's screen (app.tsx) may import, and the name each goes by in the frame's runtime. The frame carries them
// (client/src/frame/runtime.tsx) and the host builds a screen against them (host/src/studio/screens.ts), so a screen
// loads nothing from the network and every app gets the same versions. A screen imports them as it would from npm:
//
//   import { format, startOfWeek } from "date-fns";
//   import { scaleLinear } from "d3-scale";
//
// Adding one here, and to the runtime, makes it every app's; the client's package.json pins its version.
export const SCREEN_LIBRARIES = {
  react: "React",
  "react/jsx-runtime": "jsx",
  "@imp/app": "kit",
  // Dates: formatting, weeks, differences (https://date-fns.org).
  "date-fns": "dateFns",
  // Numbers: sums, means, bins and groups (https://d3js.org/d3-array).
  "d3-array": "d3Array",
  // Scales from data to a length or a colour step (https://d3js.org/d3-scale).
  "d3-scale": "d3Scale",
  // Lines, areas and arcs as SVG paths, for a chart of its own (https://d3js.org/d3-shape).
  "d3-shape": "d3Paths",
} as const;

/** The name a library goes by in the frame's runtime. */
export type RuntimeName =
  (typeof SCREEN_LIBRARIES)[keyof typeof SCREEN_LIBRARIES];
