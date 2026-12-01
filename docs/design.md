# The design system

Imp's shell, the app you open, looks like a catalogue: white paper, black ink, one cobalt action, square corners, headlines in Instrument Serif with a Pinyon Script capital, prose in Instrument Sans, and labels and numbers in IBM Plex Mono. The design system writes that look down once, in three files under `client/src/`. Every screen of the shell, and every app's screen, builds on those files and never sets a look of its own.

| File | What it holds |
| --- | --- |
| `design/tokens.css` | The tokens, as CSS custom properties: colours, the type scale, spacing, the widths a column of reading runs to, and motion |
| `design/look.css` | The text styles, one class per role of type (`t-body`, `t-label`…) |
| `kit/kit.css` | The controls' and parts' looks, for the components in `kit/`: `Button`, `IconButton`, `TextField`, `Switch`, `Segmented`, `Tabs`, `Section`, `ListRow`, `Callout`, `ErrorNote`, `Dialog`, `Confirm` and the rest |
| `kit/blocks.css` | The building blocks' and charts' looks (`kit/blocks.tsx`, `kit/charts.tsx`): `Header`, `Stat`, `Card`, `Badge`, `Table`, `Timeline`, `Sheet`, `Menu`, `BarChart`, `LineChart`, `Sparkline`, `Heatmap`. The heatmap's steps mix the accent into the soft surface, so they follow both schemes |

The kit (`client/src/kit/kit.ts`) is what a screen is built from, the shell's and every app's alike: an app's screen imports it as `@imp/app` (`sdk/kit.ts`, [Building apps](building-apps.md)).

`pnpm check` runs `scripts/design.ts`, which refuses a font, size, line height or weight, a colour of its own, or spacing in pixels in any other stylesheet or component under `client/src/`, in its CSS and in a component's `style`. A 1px hairline and a negative margin that lines a control up with the text beside it are allowed. Stylelint (`pnpm lint:css`) keeps the stylesheets themselves in order. The apps under `client/apps/` and `client/recipes/` are built from the kit too, and are not checked here; every app's screen and `app.css` are checked by the same rules when the imp previews it (`host/src/studio/look.ts`, which `scripts/design.ts` takes its rules from).

## Tokens

Colours are named by what they do, not by what they look like:

- **Ink:** `--ink-strong` for text, `--ink-muted` for what is secondary, `--ink-faint` for what is unavailable, and `--ink-on-fill` for text on a filled surface.
- **Surfaces:** `--surface-page` is the paper and `--surface-soft` a quiet panel.
- **Lines:** `--line-subtle` and `--line-strong`.
- **Accent:** `--accent` is the one action and the focus ring. `--accent-soft` is its tint, for a note that introduces or asks.
- **Meaning:** `--ink-danger` with `--danger-soft` for what went wrong or can't be undone, `--ink-warning` for what is not ready yet, and `--ink-success` for what works.

Each colour has a dark twin, which the page takes when the Mac or the browser is in dark mode.

The type scale has one token per role, `--type-display-xl` through `--type-code`. Screens use it through the text styles, not directly.

Spacing sits on a 4px grid: `--space-xxs` (2px), `xs` (4), `sm` (8), `ms` (12), `md` (16), `lg` (24), `xl` (32) and `xxl` (48), and `--space-page` (20), an app's page edge. Use the tokens for `gap`, `padding` and `margin`, such as `padding: var(--space-sm) var(--space-md)`, and the kit's `Stack` and `Row` take them by name (`gap="sm"`).

Widths: `--measure-form` for a form, `--measure-note` for a note or card, `--measure-page` for a page of reading, and `--measure-wide` for an app's dashboard (`Page width="wide"`). An app's column is `--measure-page` wide inside `--space-page`, centered, and what the shell puts above an app's screen sits in the same column. A wide window's columns have widths of their own: `--measure-sidebar` and `--measure-chat` for the chat beside a page. `--measure-bar` is how tall the bar across the top of each is.

## Layout

On a window at least 1280px wide the shell has up to three columns, told apart by their surface as well as a hairline:

- **The sidebar**, on `surface.soft`: the wordmark, New chat, the imp's pages, the apps, the conversations, and Settings at its foot. The open place is the page's paper (`surface.page`) with an ink bar down its left; a place pointed at darkens to `line.subtle`.
- **The page**, on `surface.page`, under a bar with its title. The home page has no bar: the day and the computer stand over an ink rule, then the greeting in the display serif at its largest, what to try, and the apps as a ruled grid of tiles, all in the chat's column. The composer stays at the page's foot, where the chat has it, so sending the first message moves nothing. A tile says how its app stands in small capitals: a preview, a key it waits for, or its sync. The computer's tile has a mark in its top right corner instead: green while it is ready, orange while it starts, red when it failed.
- **The chat**, on `surface.soft`, beside every page but the chat's own, which takes that room itself.

A narrower window has one column, a bar of tabs along its bottom, and the sidebar as a drawer.

Every column starts below the window's top inset (`env(safe-area-inset-top)`), which an installed web app on a phone has. In the Mac app the window's title bar is hidden and the page runs to the window's top: the traffic lights sit in the sidebar's top corner, beside the wordmark, which leaves them `--measure-traffic-lights` of room, and on a narrow window the bar across the top leaves them the same.

## Text styles

A text takes its role with the kit's `Text` (`<Text role="small" tone="muted">`), or with its class on an element of its own (`className="t-small"`), and its colour with a tone or a colour token.

| Style | For |
| --- | --- |
| `display`, `title` | A page's welcome and a screen's title, in the display serif (`Headline` draws one with its script capital) |
| `heading`, `subheading` | A section's or row's name |
| `lead`, `body`, `small` | A message, a paragraph, the line under a row |
| `label` | Small capitals: a section's name, a count, a quiet control |
| `t-control`, `t-control-lg` | A boxed control's words, and the onboarding's full-width answers |
| `mono`, `code` | What a machine reads (an address, a path), and a code to type elsewhere |
| `t-initial`, `t-monogram` | The script capital in a word, and a person's initial |

## Controls

`Button` takes `onPress`, `variant`, `disabled`, `label`, `keys` (the chord it answers to, such as `Meta+S`) and `testId`. Its children are what it says:

```tsx
<Button disabled={!ready} onPress={save} testId="secret-save" variant="primary">
  Save
</Button>
```

| Variant | For |
| --- | --- |
| `primary` | The screen's one main action, filled in the accent |
| `secondary` | Any other action, outlined |
| `accent` | The action in an accent `Callout`, outlined in the accent |
| `quiet` | A small capitals label with no box, for what sits beside the content (Sync now, Cancel, Got it) |
| `danger` | A confirmed destructive action, filled in red |
| `quiet-danger` | A quiet action that turns red when pointed at (Uninstall, Disconnect) |
| `ink` | A filled black action beside the accent's, for a second strong choice (Run now) |

A destructive action asks first, in a `Confirm`. `ButtonLink` is a link in a button's look, for what opens elsewhere. A button fills its column's width unless something holds it in, so put one that should keep its own width in a `Row`.

`Callout` says something beside the content in a tone: `accent`, `danger` or `neutral`. It draws as a tint with a rule down its left edge, never a box across the page. `ErrorNote` is a danger callout with the alert symbol.

Controls with a shape of their own stay their own components but are built from the same tokens: a tab, a row in the sidebar, a tile on the home page, a segmented choice, a symbol-only button, and the onboarding's full-width answers.

## Settings

Every Settings tab has the same layout, and so do Tricks and the App directory. They build from the kit's parts rather than spacing and ruling their own:

- A tab opens with one muted line that says what it is for, then its sections.
- `Section`: the section's name in `label` small capitals over a black rule, with an optional count or state beside it (`aside`) and an optional `note` under it.
- `ListRow`: one thing in a section, ruled off below. Its name is `lead`, what it is goes under it in `small` or `mono`, and its `actions` sit at its end, as `quiet` buttons or a `Switch`.
- `Empty`: the one line a section shows when it has no rows, or is still loading them.
- Below a section's rows, what adds to it or changes it: a `Row` of buttons, or a form of `TextField`s.
- `ErrorNote`: why a section's last action failed, under its rows.
