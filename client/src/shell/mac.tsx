// The person's Mac, in the Mac app only: the folders they share with the imp, in Settings, and the requests the imp
// sends it (docs/mac.md). The host never reaches into the Mac. The account stream carries the folders the host last
// heard of and the requests waiting; the Mac app reports its own list whenever the host's differs (`macFolders`), does
// each request with the Swift helper, which checks every path again, and answers it (`macAnswer`).
import { useEffect, useRef, useState } from "react";
import { Button } from "../kit/controls.tsx";
import { Icon } from "../kit/icon.tsx";
import { Section } from "../kit/layout.tsx";
import { call } from "./live.ts";
import { native } from "./native.ts";
import { SettingsEmpty, SettingsFoot, SettingsPage, SettingsRow } from "./parts.tsx";
import { useShell } from "./shell.ts";
import type { Account, MacFolder } from "./types.ts";

const sameFolders = (a: readonly MacFolder[], b: readonly MacFolder[]) =>
  a.length === b.length && a.every((folder, i) => folder.path === b[i]?.path && folder.name === b[i]?.name);

/**
 * Keeps the host's list of shared folders the Mac's own, and does the imp's requests, while the Mac app is open and
 * signed in. Each request is done once, however often the stream repeats it.
 */
export function useMacBridge(account: Account | undefined, signedIn: boolean) {
  const [folders, setFolders] = useState<readonly MacFolder[]>();
  const doing = useRef(new Set<string>());

  useEffect(() => {
    if (native && signedIn) {
      void native.macFolders().then(setFolders);
    }
  }, [signedIn]);

  const reported = account?.mac.folders;

  useEffect(() => {
    if (native && signedIn && folders && reported && !sameFolders(folders, reported)) {
      void call("macFolders", [folders.map(({ name, path }) => ({ name, path }))]);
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
        void native
          .macDo({ id: request.id, op: request.op, path: request.path, to: request.to, text: request.text })
          .then(async (reply) => await call("macAnswer", [request.id, reply]))
          .catch(async (cause: unknown) =>
            await call("macAnswer", [request.id, { ok: false, error: String(cause), value: null }])
          );
      }
    }
  }, [requests, signedIn]);

  return setFolders;
}

/** Settings → This Mac: the folders shared with the imp, with Add and Remove. */
export function MacSettings() {
  const { account } = useShell();
  const [busy, setBusy] = useState(false);
  const folders = account.mac.folders;

  const change = async (step: () => Promise<readonly MacFolder[]>) => {
    setBusy(true);
    try {
      const next = await step();

      await call("macFolders", [next.map(({ name, path }) => ({ name, path }))]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SettingsPage
      intro="Folders on this Mac your imp may work in when you ask it to: list, read, write, move and put in the Trash. Nothing is replaced, and nothing leaves the Trash."
      testId="mac"
    >
      <Section title="Shared folders">
        {folders.length === 0 && <SettingsEmpty message="No folders shared yet." testId="mac-empty" />}
        {folders.map((folder, i) => (
          <SettingsRow key={folder.path} testId={`mac-folder-${i}`}>
            <Icon name="folder" />
            <div className="s-stack s-gap-xxs s-grow">
              <span className="t-lead">{folder.name}</span>
              <span className="t-mono ink-muted wrap-anywhere">{folder.path}</span>
            </div>
            <Button
              disabled={busy}
              onPress={() => void change(async () => (native ? await native.removeMacFolder(folder.path) : folders))}
              testId={`mac-remove-${i}`}
              variant="quiet-danger"
            >
              Remove
            </Button>
          </SettingsRow>
        ))}
        <SettingsFoot>
          <div>
            <Button
              disabled={busy}
              onPress={() => void change(async () => (native ? await native.chooseMacFolder() : folders))}
              testId="mac-add"
            >
              Share a folder
            </Button>
          </div>
        </SettingsFoot>
      </Section>
    </SettingsPage>
  );
}
