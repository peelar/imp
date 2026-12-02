// The person's Mac, in the Mac app only: the folders they share with the imp (with drag-and-drop and Reveal in Finder),
// the speech model meetings are transcribed with (transcription.tsx), desktop preferences (Open at login, Quick Ask),
// and the requests the imp sends it (docs/mac.md). The host never reaches into the Mac. The account stream carries the
// folders the host last heard of and the requests waiting; the Mac app reports its own list whenever the host's
// differs (`macFolders`), does each request in the main process, which checks every path again, and answers it
// (`macAnswer`).
import { useEffect, useRef, useState } from "react";
import { Button, Switch } from "../../kit/controls.tsx";
import { Icon } from "../../kit/icon.tsx";
import { Section } from "../../kit/layout.tsx";
import { nothingToUndo } from "../../app/env.ts";
import { call } from "../../app/live.ts";
import { type Native, native } from "../../app/native.ts";
import {
  SettingsEmpty,
  SettingsFoot,
  SettingsPage,
  SettingsRow,
} from "../../app/parts.tsx";
import { useShell } from "../../app/shell.ts";
import type { Json } from "../../kit/data.tsx";
import type { Account, MacFolder, MacRequest } from "../../app/types.ts";
import { runOn } from "../../app/use-call.ts";
import { TranscriptionSection } from "./transcription.tsx";

const sameFolders = (a: readonly MacFolder[], b: readonly MacFolder[]) =>
  a.length === b.length &&
  a.every(
    (folder, i) => folder.path === b[i]?.path && folder.name === b[i]?.name
  );

/** Does one of the imp's requests on this Mac, and answers the host with what came of it. */
async function answer(mac: Native, request: MacRequest) {
  let reply: Json;

  try {
    reply = await mac.macDo({
      id: request.id,
      op: request.op,
      path: request.path,
      to: request.to,
      text: request.text,
    });
  } catch (cause) {
    reply = { ok: false, error: String(cause), value: null };
  }

  await call("macAnswer", [request.id, reply]);
}

/**
 * Keeps the host's list of shared folders the Mac's own, and does the imp's requests, while the Mac app is open and
 * signed in. Each request is done once, however often the stream repeats it.
 */
export function useMacBridge(account: Account | undefined, signedIn: boolean) {
  const [folders, setFolders] = useState<readonly MacFolder[]>();
  const doing = useRef(new Set<string>());

  useEffect(() => {
    const mac = native;

    if (!mac || !signedIn) {
      return nothingToUndo;
    }

    let current = true;

    const read = async () => {
      const shared = await mac.macFolders();

      if (current) {
        setFolders(shared);
      }
    };

    runOn("macFolders", read());

    return () => {
      current = false;
    };
  }, [signedIn]);

  const reported = account?.mac.folders;

  useEffect(() => {
    const known = native !== undefined && signedIn;

    if (known && folders && reported && !sameFolders(folders, reported)) {
      runOn(
        "macFolders",
        call("macFolders", [folders.map(({ name, path }) => ({ name, path }))])
      );
    }
  }, [folders, reported, signedIn]);

  const requests = account?.mac.requests;

  useEffect(() => {
    if (!native || !signedIn || !requests) {
      return;
    }

    for (const request of requests) {
      if (!doing.current.has(request.id)) {
        doing.current.add(request.id);
        runOn("macAnswer", answer(native, request));
      }
    }
  }, [requests, signedIn]);

  return setFolders;
}

/** Desktop preferences on this Mac: Open at login and the global Quick-Ask panel. */
function DesktopSection() {
  const [atLogin, setAtLogin] = useState(false);

  useEffect(() => {
    const mac = native;

    if (!mac) {
      return nothingToUndo;
    }

    let current = true;

    const read = async () => {
      const on = await mac.openAtLogin();

      if (current) {
        setAtLogin(on);
      }
    };

    runOn("openAtLogin", read());

    return () => {
      current = false;
    };
  }, []);

  return (
    <Section title="This Mac">
      <SettingsRow testId="mac-login-item">
        <div className="s-stack s-gap-xxs s-grow">
          <span className="t-lead">Open at login</span>
          <span className="t-small ink-muted">
            Start Imp automatically when you sign in to your Mac so
            notifications, shared folders and call detection stay ready.
          </span>
        </div>
        <Switch
          checked={atLogin}
          label="Open Imp at login"
          onChange={(on) => {
            const toggle = async () => {
              if (native) {
                setAtLogin(await native.setOpenAtLogin(on));
              }
            };

            runOn("setOpenAtLogin", toggle());
          }}
          testId="mac-open-at-login"
        />
      </SettingsRow>
      <SettingsRow testId="mac-quick-ask">
        <div className="s-stack s-gap-xxs s-grow">
          <span className="t-lead">Quick Ask</span>
          <span className="t-small ink-muted">
            Press ⌥Space anywhere on your Mac to ask your imp or jump straight
            to an app.
          </span>
        </div>
        <Button
          onPress={() => {
            native?.openQuickAsk();
          }}
          testId="mac-open-quick-ask"
          variant="secondary"
        >
          Open Quick Ask
        </Button>
      </SettingsRow>
    </Section>
  );
}

function FolderRow({
  folder,
  index,
  busy,
  onRemove,
}: {
  readonly folder: MacFolder;
  readonly index: number;
  readonly busy: boolean;
  readonly onRemove: () => void;
}) {
  return (
    <SettingsRow testId={`mac-folder-${index}`}>
      <Icon name="folder" />
      <div className="s-stack s-gap-xxs s-grow">
        <span className="t-lead">{folder.name}</span>
        <span className="t-mono ink-muted wrap-anywhere">{folder.path}</span>
      </div>
      <Button
        disabled={busy}
        onPress={() => {
          native?.revealMacFolder(folder.path);
        }}
        testId={`mac-reveal-${index}`}
        variant="quiet"
      >
        Reveal
      </Button>
      <Button
        disabled={busy}
        onPress={onRemove}
        testId={`mac-remove-${index}`}
        variant="quiet-danger"
      >
        Remove
      </Button>
    </SettingsRow>
  );
}

function droppedPaths(mac: Native, files: readonly File[]) {
  const paths: string[] = [];

  for (const file of files) {
    const at = mac.filePath(file);

    if (at !== "") {
      paths.push(at);
    }
  }

  return paths;
}

/** Settings → Your Mac: the folders shared with the imp, with Add, drag-and-drop, Reveal in Finder, and Remove. */
export function MacSettings() {
  const { account } = useShell();
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const { folders } = account.mac;

  const change = async (step: () => Promise<readonly MacFolder[]>) => {
    setBusy(true);

    try {
      const next = await step();

      await call("macFolders", [
        next.map(({ name, path }) => ({ name, path })),
      ]);
    } catch (cause) {
      console.warn("macFolders:", cause);
    }

    setBusy(false);
  };

  const dropFolders = (files: readonly File[]) => {
    const mac = native;
    const paths = mac ? droppedPaths(mac, files) : [];

    if (!mac || paths.length === 0) {
      return;
    }

    runOn(
      "addMacFolders",
      change(async () => await mac.addMacFolders(paths))
    );
  };

  return (
    <SettingsPage
      intro="Folders on this Mac your imp may work in when you ask it to: list, read, write, move and put in the Trash. Nothing is replaced, and nothing leaves the Trash."
      testId="mac"
    >
      <div
        className={over ? "s-drop-zone s-over" : "s-drop-zone"}
        onDragLeave={() => {
          setOver(false);
        }}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          dropFolders([...event.dataTransfer.files]);
        }}
      >
        <Section
          note="Drop folders here from Finder, or choose one below."
          title="Shared folders"
        >
          {folders.length === 0 && (
            <SettingsEmpty
              message="No folders shared yet."
              testId="mac-empty"
            />
          )}
          {folders.map((folder, i) => (
            <FolderRow
              busy={busy}
              folder={folder}
              index={i}
              key={folder.path}
              onRemove={() => {
                runOn(
                  "removeMacFolder",
                  change(async () =>
                    native ? await native.removeMacFolder(folder.path) : folders
                  )
                );
              }}
            />
          ))}
          <SettingsFoot>
            <div>
              <Button
                disabled={busy}
                onPress={() => {
                  runOn(
                    "chooseMacFolder",
                    change(async () =>
                      native ? await native.chooseMacFolder() : folders
                    )
                  );
                }}
                testId="mac-add"
              >
                Share a folder
              </Button>
            </div>
          </SettingsFoot>
        </Section>
      </div>
      <TranscriptionSection />
      <DesktopSection />
    </SettingsPage>
  );
}
