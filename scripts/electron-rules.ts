// Imp's own lint rules for the Mac app (client/desktop), an oxlint JS plugin that oxlint.config.ts loads. Electron's
// security checklist and its main-process performance rules are easy to break by accident, and an agent breaks them
// to get a feature working, so each rule here refuses one such shortcut and says what to write instead.
// scripts/lint-policy.ts proves each still fires.
//
//   web-preferences     every window keeps sandbox and context isolation on, and nothing that opens Node to a page
//   no-sync-ipc         no sendSync or event.returnValue: a synchronous message blocks the page until main answers
//   no-blocking-main    no synchronous file or process call in the main process, which freezes every window
//   open-external       links leave the app only through links.ts, which lets only http(s) through
//   ipc-sender          every IPC handler checks which frame sent the message before it acts
//   preload-bridge      the preload hands the page functions of its own, never ipcRenderer or a channel it picks
//   guarded-navigation  a file that opens a window decides where it may navigate and what a new window does
import { definePlugin, defineRule, type ESTree } from "@oxlint/plugins";

type Node = ESTree.Node;

/** Whether `node` sits inside `outer`: some node up its chain of parents is `outer`. */
function within(node: Node, outer: Node) {
  for (let at: Node | null = node; at !== null; at = at.parent) {
    if (at === outer) {
      return true;
    }
  }

  return false;
}

/** The name a callee or a key goes by: `f` in `f()`, `send` in `a.send()` or `{ send: … }`. */
function nameOf(node: Node | null | undefined): string {
  if (!node) {
    return "";
  }

  if (node.type === "Identifier") {
    return node.name;
  }

  if (node.type === "MemberExpression" && !node.computed) {
    return nameOf(node.property);
  }

  return node.type === "Literal" ? String(node.value) : "";
}

/** Whether `node` is `object.property`, such as `shell.openExternal`. */
const isMember = (node: Node, object: string, property: string) =>
  node.type === "MemberExpression" &&
  node.object.type === "Identifier" &&
  node.object.name === object &&
  nameOf(node) === property;

/** The literal value a property of an object literal is set to, by its key; undefined when it is not a literal. */
function literals(object: ESTree.ObjectExpression) {
  const values = new Map<string, unknown>();

  for (const property of object.properties) {
    if (property.type === "Property") {
      values.set(
        nameOf(property.key),
        property.value.type === "Literal" ? property.value.value : undefined
      );
    }
  }

  return values;
}

const REQUIRED = new Map([
  [
    "sandbox",
    "a page that is not sandboxed runs with Node's reach if it is ever compromised",
  ],
  [
    "contextIsolation",
    "without it the page shares the preload's globals, and can reach what the preload holds",
  ],
]);

const FORBIDDEN = new Map<string, unknown>([
  ["nodeIntegration", true],
  ["nodeIntegrationInWorker", true],
  ["nodeIntegrationInSubFrames", true],
  ["webSecurity", false],
  ["allowRunningInsecureContent", true],
  ["experimentalFeatures", true],
  ["webviewTag", true],
  ["enableRemoteModule", true],
]);

const webPreferences = defineRule({
  meta: { type: "problem" },
  create(context) {
    const check = (prefs: ESTree.ObjectExpression) => {
      const set = literals(prefs);

      for (const [key, why] of REQUIRED) {
        if (set.get(key) !== true) {
          context.report({
            node: prefs,
            message: `Set \`${key}: true\` in webPreferences: ${why}. Give the page what it needs through the preload's contextBridge instead.`,
          });
        }
      }

      for (const [key, unsafe] of FORBIDDEN) {
        if (set.has(key) && set.get(key) === unsafe) {
          context.report({
            node: prefs,
            message: `Remove \`${key}: ${String(unsafe)}\` from webPreferences: it opens the page to Node or to other origins. Do the work in the main process and expose a narrow call through the preload.`,
          });
        }
      }

      if (set.has("enableBlinkFeatures")) {
        context.report({
          node: prefs,
          message:
            "Remove `enableBlinkFeatures`: experimental Blink features are unreviewed attack surface.",
        });
      }
    };

    return {
      NewExpression(node) {
        const [options] = node.arguments;

        if (
          !/^(?:BrowserWindow|WebContentsView|BrowserView)$/.test(
            nameOf(node.callee)
          )
        ) {
          return;
        }

        const prefs =
          options?.type === "ObjectExpression"
            ? options.properties.find(
                (p): p is ESTree.ObjectProperty =>
                  p.type === "Property" && nameOf(p.key) === "webPreferences"
              )
            : undefined;

        if (prefs?.value.type === "ObjectExpression") {
          check(prefs.value);
        } else {
          context.report({
            node,
            message: `Give this ${nameOf(node.callee)} an inline \`webPreferences: { sandbox: true, contextIsolation: true }\`, so the check can see the page is sandboxed.`,
          });
        }
      },
    };
  },
});

const noSyncIpc = defineRule({
  meta: { type: "problem" },
  create(context) {
    return {
      CallExpression(node) {
        if (
          nameOf(node.callee) === "sendSync" &&
          node.callee.type === "MemberExpression"
        ) {
          context.report({
            node,
            message:
              "Use `ipcRenderer.invoke` and an `ipcMain.handle` handler: `sendSync` blocks the page until the main process answers.",
          });
        }
      },
      AssignmentExpression(node) {
        if (
          node.left.type === "MemberExpression" &&
          nameOf(node.left) === "returnValue"
        ) {
          context.report({
            node,
            message:
              "Answer with `ipcMain.handle` and return the value: `event.returnValue` serves a synchronous message.",
          });
        }
      },
    };
  },
});

/** Node's synchronous file and process calls, by the name before their `Sync`. */
const BLOCKING = new Set(
  "access appendFile chmod chown copyFile cp exists fstat lstat mkdir mkdtemp open opendir read readdir readFile readlink realpath rename rm rmdir stat statfs symlink truncate unlink utimes write writeFile exec execFile spawn".split(
    " "
  )
);

const isBlocking = (name: string) =>
  name.endsWith("Sync") && BLOCKING.has(name.slice(0, -4));

const noBlockingMain = defineRule({
  meta: { type: "problem" },
  create(context) {
    return {
      CallExpression(node) {
        const name = nameOf(node.callee);

        if (isBlocking(name)) {
          context.report({
            node,
            message: `Use the promise form of \`${name}\` (node:fs/promises, or spawn with events): the main process runs every window's input and IPC, and a synchronous call freezes them all while it waits.`,
          });
        }
      },
    };
  },
});

const openExternal = defineRule({
  meta: { type: "problem" },
  create(context) {
    return {
      CallExpression(node) {
        if (
          isMember(node.callee, "shell", "openExternal") &&
          !context.filename.endsWith("/links.ts")
        ) {
          context.report({
            node,
            message:
              "Call `openLink` from ./links.ts: it opens only http(s) addresses, so a page can't make the Mac open a file or another app's URL scheme.",
          });
        }
      },
    };
  },
});

/** Whether a handler looks at who sent the message: reads `.senderFrame`, or hands its event to a check. */
function checksSender(body: string, event: string) {
  const handsOn = new RegExp(String.raw`\(\s*${event}\s*[,)]`);

  return body.includes(".senderFrame") || handsOn.test(body);
}

const IPC_MAIN = new Set(["handle", "handleOnce", "on", "once"]);

/** The handler an `ipcMain.handle(…)` style call registers; undefined for any other call. */
function ipcHandler(node: ESTree.CallExpression) {
  const [, handler] = node.arguments;

  const registers =
    node.callee.type === "MemberExpression" &&
    nameOf(node.callee.object) === "ipcMain";

  const isFunction =
    handler?.type === "ArrowFunctionExpression" ||
    handler?.type === "FunctionExpression";

  return registers && IPC_MAIN.has(nameOf(node.callee)) && isFunction
    ? handler
    : undefined;
}

const ipcSender = defineRule({
  meta: { type: "problem" },
  create(context) {
    return {
      CallExpression(node) {
        const handler = ipcHandler(node);

        if (!handler) {
          return;
        }

        const [event] = handler.params;

        if (
          event?.type !== "Identifier" ||
          !checksSender(context.sourceCode.getText(handler.body), event.name)
        ) {
          context.report({
            node,
            message:
              "Check the sender before acting: name the handler's event and refuse any frame that is not the app's own page (`event.senderFrame === event.sender.mainFrame` and its URL is the app's origin). An app's frame or a page the window navigated to can send IPC too.",
          });
        }
      },
    };
  },
});

const IPC_RENDERER = new Set(["invoke", "send", "on", "once", "off"]);

/** Whether `found` is `ipcRenderer` used as a value, not called or read a method of. */
const handsOver = (found: ESTree.IdentifierReference) =>
  !(
    found.parent.type === "MemberExpression" && found.parent.object === found
  ) &&
  !(found.parent.type === "CallExpression" && found.parent.callee === found);

/** The channel of an `ipcRenderer.invoke(channel, …)` style call, when it is not one the preload names. */
function pickedChannel(node: ESTree.CallExpression) {
  const sends =
    node.callee.type === "MemberExpression" &&
    nameOf(node.callee.object) === "ipcRenderer" &&
    IPC_RENDERER.has(nameOf(node.callee));

  const [channel] = node.arguments;

  const named =
    channel?.type === "Literal" || channel?.type === "TemplateLiteral";

  return sends && !named ? channel : undefined;
}

const preloadBridge = defineRule({
  meta: { type: "problem" },
  create(context) {
    const exposed: Node[] = [];

    return {
      CallExpression(node) {
        const [, given] = node.arguments;

        if (
          isMember(node.callee, "contextBridge", "exposeInMainWorld") &&
          given
        ) {
          exposed.push(given);
        }

        const channel = pickedChannel(node);

        if (channel) {
          context.report({
            node: channel,
            message:
              "Name the IPC channel in the preload: a channel the page passes in lets it reach any handler.",
          });
        }
      },
      "Identifier[name='ipcRenderer']:exit"(node: ESTree.IdentifierReference) {
        if (handsOver(node) && exposed.some((outer) => within(node, outer))) {
          context.report({
            node,
            message:
              "Don't hand the page `ipcRenderer` or one of its methods: wrap each call in a function of the preload's own, on a channel the preload names.",
          });
        }
      },
    };
  },
});

const guardedNavigation = defineRule({
  meta: { type: "problem" },
  create(context) {
    const windows: Node[] = [];
    let opens = false;
    let navigates = false;

    return {
      NewExpression(node) {
        if (nameOf(node.callee) === "BrowserWindow") {
          windows.push(node);
        }
      },
      CallExpression(node) {
        const [first] = node.arguments;

        opens ||= nameOf(node.callee) === "setWindowOpenHandler";
        navigates ||=
          nameOf(node.callee) === "on" && nameOf(first) === "will-navigate";
      },
      "Program:exit"() {
        for (const node of opens && navigates ? [] : windows) {
          context.report({
            node,
            message:
              "Decide where this window may go: call `webContents.setWindowOpenHandler` (deny, and open http(s) links with openLink) and handle `will-navigate` (stay on the app's own origin) in this file.",
          });
        }
      },
    };
  },
});

export default definePlugin({
  meta: { name: "imp-electron" },
  rules: {
    "web-preferences": webPreferences,
    "no-sync-ipc": noSyncIpc,
    "no-blocking-main": noBlockingMain,
    "open-external": openExternal,
    "ipc-sender": ipcSender,
    "preload-bridge": preloadBridge,
    "guarded-navigation": guardedNavigation,
  },
});
