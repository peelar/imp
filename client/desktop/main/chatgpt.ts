// Signing in to ChatGPT from the Mac app (host/src/account/account.ts): OpenAI's page opens in a sign-in window of the
// app's own, and when OpenAI sends the window on to its loopback callback, the window stops there and hands the shell
// that address, as the person would by pasting it. The window catches the redirect itself, so nothing needs to listen
// on the callback's port, and a host on this Mac that already does is left alone. The window keeps its own cookies,
// apart from the shell's.
import {
  BrowserWindow,
  nativeTheme,
  type BrowserWindow as Window,
} from "electron";
import { openLink, report } from "./links.ts";

const CALLBACK = "http://127.0.0.1:1455/auth/callback";

/** The address OpenAI came back to (\"\" when the person closed the window), and whether to open the page elsewhere. */
export async function chatgptSignIn(parent: Window | undefined, url: string) {
  const state = URL.canParse(url)
    ? (new URL(url).searchParams.get("state") ?? "")
    : "";

  if (state === "" || !url.startsWith("https://auth.openai.com/")) {
    return { address: "", open: true };
  }

  const sheet = new BrowserWindow({
    parent,
    modal: parent !== undefined,
    width: 520,
    height: 720,
    title: "Sign in to ChatGPT",
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#0d0d0d" : "#ffffff",
    webPreferences: {
      partition: "persist:chatgpt",
      sandbox: true,
      contextIsolation: true,
    },
  });

  const { promise, resolve } = Promise.withResolvers<{
    address: string;
    open: boolean;
  }>();

  const landed = (event: { preventDefault: () => void }, address: string) => {
    if (!address.startsWith(CALLBACK)) {
      return;
    }

    event.preventDefault();

    if (new URL(address).searchParams.get("state") === state) {
      resolve({ address, open: false });
      sheet.close();
    }
  };

  sheet.webContents.on("will-redirect", landed);
  sheet.webContents.on("will-navigate", landed);
  // A page OpenAI opens in a new window (its help, its terms) goes to the browser.
  sheet.webContents.setWindowOpenHandler(({ url: next }) => {
    openLink(next).catch(report);

    return { action: "deny" };
  });
  sheet.on("closed", () => {
    resolve({ address: "", open: false });
  });

  // Catching the redirect aborts the load that led to it, which is how the sign-in ends, not a failure.
  await sheet.loadURL(url).catch((cause: unknown) => {
    if (!String(cause).includes("ERR_ABORTED")) {
      report(cause);
    }
  });

  return await promise;
}
