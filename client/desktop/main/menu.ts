// The menu bar: the menus a Mac app has, with the shell's commands in them. The page reports the commands on its
// screen whenever they change, each a control that declares its chord in `aria-keyshortcuts` (client/src/app/keys.ts),
// and a command chosen from the menu presses that control on the page, as its keys do. Settings sits in the app's
// menu, as on every Mac app; ⌘1 to ⌘9 open the apps from Go; Back/Forward and Focus Message sit alongside them; the
// chat beside an app and the conversations drawer show and hide from View; Quick Ask and New Window sit in File.
import { app, Menu, type MenuItemConstructorOptions } from "electron";

export type Command = { readonly chord: string; readonly label: string };

export type MenuActions = {
  readonly press: (chord: string) => void;
  readonly quickAsk: () => void;
  readonly focusMessage: () => void;
  readonly navigate: (dir: "back" | "forward") => void;
  readonly newWindow: () => void;
  readonly checkUpdate: () => void;
  readonly openLogs: () => void;
};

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

function commandItems(
  commands: readonly Command[],
  menu: string,
  press: (chord: string) => void
): MenuItemConstructorOptions[] {
  return commands.flatMap(({ chord, label }) =>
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
}

function appSubmenu(
  settings: readonly MenuItemConstructorOptions[],
  actions: MenuActions
): MenuItemConstructorOptions[] {
  return [
    { role: "about" },
    {
      label: "Check for Updates…",
      click: () => {
        actions.checkUpdate();
      },
    },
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
  ];
}

function viewSubmenu(
  view: readonly MenuItemConstructorOptions[],
  actions: MenuActions
): MenuItemConstructorOptions[] {
  return [
    ...view,
    ...(view.length > 0 ? [SEPARATOR] : []),
    {
      label: "Focus Message",
      accelerator: "Command+L",
      click: () => {
        actions.focusMessage();
      },
    },
    SEPARATOR,
    ...(app.isPackaged ? [] : DEVELOPMENT),
    { role: "resetZoom" },
    { role: "zoomIn" },
    { role: "zoomOut" },
    SEPARATOR,
    { role: "togglefullscreen" },
  ];
}

/** Sets the menu bar, with `commands` in their menus plus native Mac actions. */
export function setMenu(commands: readonly Command[], actions: MenuActions) {
  const settings = commandItems(commands, "app", actions.press);
  const file = commandItems(commands, "file", actions.press);
  const view = commandItems(commands, "view", actions.press);
  const go = commandItems(commands, "go", actions.press);

  const template: MenuItemConstructorOptions[] = [
    { label: app.name, submenu: appSubmenu(settings, actions) },
    {
      label: "File",
      submenu: [
        ...file,
        {
          label: "Quick Ask…",
          accelerator: "Option+Space",
          click: () => {
            actions.quickAsk();
          },
        },
        {
          label: "New Window",
          accelerator: "Shift+Command+N",
          click: () => {
            actions.newWindow();
          },
        },
        SEPARATOR,
        { role: "close" },
      ],
    },
    { role: "editMenu" },
    { label: "View", submenu: viewSubmenu(view, actions) },
    {
      label: "Go",
      submenu: [
        {
          label: "Back",
          accelerator: "Command+[",
          click: () => {
            actions.navigate("back");
          },
        },
        {
          label: "Forward",
          accelerator: "Command+]",
          click: () => {
            actions.navigate("forward");
          },
        },
        ...(go.length > 0 ? [SEPARATOR, ...go] : []),
      ],
    },
    { role: "windowMenu" },
    {
      label: "Help",
      submenu: [
        {
          label: "Open App Data Folder",
          click: () => {
            actions.openLogs();
          },
        },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
