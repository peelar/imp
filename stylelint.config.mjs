// Ultracite's Stylelint policy for the shell's CSS (client/src): standard rules and an idiomatic property order. The
// colours, fonts and spacing themselves are the design check's (scripts/design.ts).
import ultracite from "ultracite/stylelint";

export default {
  ...ultracite,
  rules: {
    ...ultracite.rules,
    // A layout's named areas read as a picture, with its columns and rows beside them; `grid-template` folds all three
    // into one value nobody can read.
    "declaration-block-no-redundant-longhand-properties": [true, { ignoreShorthands: ["grid-template"] }],
  },
};
