// The menu bar: the menus a Mac app has, with the shell's commands in them. The page reports the commands on its
// screen whenever they change, each a control that declares its chord in `aria-keyshortcuts` (client/src/app/keys.ts),
// and a command chosen from the menu presses that control on the page, as its keys do. Settings sits in the app's
// menu, as on every Mac app; ⌘1 to ⌘9 open the apps from Go; the chat beside an app and the conversations drawer show
// and hide from View; the rest is in File. A key the page handles never reaches the menu, so a chord presses once.
import { app, Menu, type MenuItemConstructorOptions } from "electron";

export type Command = { readonly chord: string; readonly label: string };

const KEYS = new Map([
  ["Meta", "Command"],
  ["Control", "Control"],
  ["Alt", "Option"],
  ["Shift", "Shift"],
]);

/** An `aria-keyshortcuts` chord, such as "Control+Meta+S", as Electron's accelerator: "Control+Command+S". */
const accelerator = (chord: string) =>
  chord
    .split("+")
    .map((key) => KEYS.get(key) ?? key)
    .join("+");

const SEPARATOR: MenuItemConstructorOptions = { type: "separator" };

/** Which menu a command goes in, by its chord. */
function menuOf(chord: string) {
  if (chord === "Meta+,") {
    return "app";
  }

  if (/^Meta\+\d$/.test(chord)) {
    return "go";
  }

  return chord.startsWith("Control+") ? "view" : "file";
}

/** The development build's tools: reloading the page and its inspector. ⌘R is the shell's own (a routine's Run now). */
const DEVELOPMENT: MenuItemConstructorOptions[] = [
  { role: "reload", accelerator: "Shift+Command+R" },
  { role: "toggleDevTools" },
  SEPARATOR,
];

/** Sets the menu bar, with `commands` in their menus; choosing one calls `press` with its chord. */
export function setMenu(
  commands: readonly Command[],
  press: (chord: string) => void
) {
  const items = (menu: string): MenuItemConstructorOptions[] =>
    commands.flatMap(({ chord, label }) =>
      menuOf(chord) === menu
        ? [
            {
              label,
              accelerator: accelerator(chord),
              click: () => {
                press(chord);
              },
            },
          ]
        : []
    );

  const settings = items("app");
  const file = items("file");
  const go = items("go");

  const template: MenuItemConstructorOptions[] = [
    {
      label: app.name,
      submenu: [
        { role: "about" },
        SEPARATOR,
        ...settings,
        ...(settings.length > 0 ? [SEPARATOR] : []),
        { role: "services" },
        SEPARATOR,
        { role: "hide" },
        { role: "hideOthers" },
        { role: "unhide" },
        SEPARATOR,
        { role: "quit" },
      ],
    },
    {
      label: "File",
      submenu: [
        ...file,
        ...(file.length > 0 ? [SEPARATOR] : []),
        { role: "close" },
      ],
    },
    { role: "editMenu" },
    {
      label: "View",
      submenu: [
        ...items("view"),
        SEPARATOR,
        ...(app.isPackaged ? [] : DEVELOPMENT),
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        SEPARATOR,
        { role: "togglefullscreen" },
      ],
    },
    ...(go.length > 0 ? [{ label: "Go", submenu: go }] : []),
    { role: "windowMenu" },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
