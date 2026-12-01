// Native macOS right-click context menu for every Imp window: spelling suggestions and Learn Spelling (so
// `spellcheck: true` actually lets a person fix words), Look Up, Cut/Copy/Paste, link actions, image copy, and
// Inspect Element in development builds.
import {
  app,
  clipboard,
  type ContextMenuParams,
  Menu,
  type MenuItemConstructorOptions,
  type WebContents,
} from "electron";
import { openLink, report } from "./links.ts";

const WEB = /^https?:\/\//;
const SEPARATOR: MenuItemConstructorOptions = { type: "separator" };

function spellingItems(
  contents: WebContents,
  params: ContextMenuParams
): MenuItemConstructorOptions[] {
  if (!params.misspelledWord) {
    return [];
  }

  const suggestions: MenuItemConstructorOptions[] =
    params.dictionarySuggestions.length > 0
      ? params.dictionarySuggestions.slice(0, 6).map((word) => ({
          label: word,
          click: () => {
            contents.replaceMisspelling(word);
          },
        }))
      : [{ label: "No Guesses Found", enabled: false }];

  return [
    ...suggestions,
    SEPARATOR,
    {
      label: "Learn Spelling",
      click: () => {
        contents.session.addWordToSpellCheckerDictionary(params.misspelledWord);
      },
    },
    SEPARATOR,
  ];
}

function editItems(params: ContextMenuParams): MenuItemConstructorOptions[] {
  if (params.isEditable) {
    return [
      { role: "undo", enabled: params.editFlags.canUndo },
      { role: "redo", enabled: params.editFlags.canRedo },
      SEPARATOR,
      { role: "cut", enabled: params.editFlags.canCut },
      { role: "copy", enabled: params.editFlags.canCopy },
      { role: "paste", enabled: params.editFlags.canPaste },
      { role: "pasteAndMatchStyle", enabled: params.editFlags.canPaste },
      { role: "selectAll", enabled: params.editFlags.canSelectAll },
    ];
  }

  if (params.selectionText.trim() !== "") {
    return [
      ...(process.platform === "darwin"
        ? [
            {
              label: `Look Up “${params.selectionText.trim().slice(0, 32)}”`,
              click: () => {
                // Handled by attachContextMenu via contents reference when built.
              },
            },
          ]
        : []),
      { role: "copy" },
    ];
  }

  return [];
}

function mediaAndLinkItems(
  contents: WebContents,
  params: ContextMenuParams
): MenuItemConstructorOptions[] {
  const items: MenuItemConstructorOptions[] = [];

  if (WEB.test(params.linkURL)) {
    items.push(
      {
        label: "Open Link in Browser",
        click: () => {
          openLink(params.linkURL).catch(report);
        },
      },
      {
        label: "Copy Link",
        click: () => {
          clipboard.writeText(params.linkURL).catch(report);
        },
      }
    );
  }

  if (params.mediaType === "image") {
    items.push({
      label: "Copy Image",
      click: () => {
        contents.copyImageAt(params.x, params.y);
      },
    });
  }

  return items;
}

/** Attaches the native context menu to `contents`. */
export function attachContextMenu(contents: WebContents) {
  contents.on("context-menu", (_event, params) => {
    const items: MenuItemConstructorOptions[] = [
      ...spellingItems(contents, params),
      ...mediaAndLinkItems(contents, params),
    ];

    const edits = editItems(params).map((item) =>
      item.label?.startsWith("Look Up")
        ? {
            ...item,
            click: () => {
              contents.showDefinitionForSelection();
            },
          }
        : item
    );

    if (items.length > 0 && edits.length > 0) {
      items.push(SEPARATOR);
    }

    items.push(...edits);

    if (!app.isPackaged) {
      if (items.length > 0) {
        items.push(SEPARATOR);
      }

      items.push({
        label: "Inspect Element",
        click: () => {
          contents.inspectElement(params.x, params.y);
        },
      });
    }

    if (items.length > 0) {
      Menu.buildFromTemplate(items).popup();
    }
  });
}
