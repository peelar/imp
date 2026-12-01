// What the host answers the shell, by the names its live sources use (host/src/shell-api.ts and each context's
// shell.ts). The account stream carries everything Settings shows, so the shell opens few streams.

export type Reply = { readonly ok: boolean; readonly error: string };

export type ChatMessage = {
  readonly id: string;
  /** "user", "assistant" (Markdown), "activity" (a tool call, in words), "thinking" or "error". */
  readonly role: string;
  readonly text: string;
  readonly title: string;
  readonly detail: string;
  readonly icon: string;
  readonly failed: boolean;
  /** The images the person sent with the message, each the host's path for it (/api/image/…). */
  readonly images: readonly string[];
};

export type ChatSummary = {
  readonly id: string;
  readonly title: string;
  readonly working: boolean;
};

/** A row's thread: `state` is "working", "ready" (its work ended and the person has not opened it) or "idle". */
type RowThread = {
  readonly id: string;
  readonly app: string;
  readonly row: string;
  readonly title: string;
  readonly state: string;
};

export type ChatState = {
  readonly messages: readonly ChatMessage[];
  readonly busy: boolean;
  readonly browsing: boolean;
  readonly current: string;
  readonly routine: string;
  readonly conversations: readonly ChatSummary[];
  readonly archived: readonly ChatSummary[];
  readonly threads: readonly RowThread[];
};

/**
 * An installed app. `undo` says what undoing its last save does: "" (nothing to undo), "keep", "data" or "remove".
 * `screen` names the version of its screen the shell shows (/api/screen/<id>?v=<screen>).
 */
export type AppTile = {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly symbol: string;
  readonly cover: string;
  readonly draft: boolean;
  readonly undo: string;
  readonly reads: string;
  readonly sync: string;
  readonly needs: string;
  readonly screen: string;
};

export type Computer = {
  /** "container", "cloud", "own", "dev" or "none". */
  readonly kind: string;
  /** "none", "starting", "ready", "failed", "resting" or "off". */
  readonly status: string;
  readonly error: string;
  readonly name: string;
  readonly size: string;
  readonly device: string;
  readonly containerAvailable: boolean;
  readonly containerProblem: string;
  readonly cloudAvailable: boolean;
  readonly sizes: readonly { readonly id: string; readonly label: string }[];
  readonly devices: readonly {
    readonly id: string;
    readonly name: string;
    readonly problem: string;
  }[];
  readonly tailnetError: string;
  readonly setupPrompt: string;
};

type MemoryEntry = {
  readonly id: string;
  readonly title: string;
  readonly kind: string;
  readonly facts: readonly string[];
  readonly links: readonly string[];
};

type Memory = {
  readonly name: string;
  readonly location: string;
  readonly entries: readonly MemoryEntry[];
};

type SecretService = {
  readonly id: string;
  readonly label: string;
  readonly hosts: string;
  readonly env: string;
};

export type Secret = {
  readonly name: string;
  /** "key" or "login". */
  readonly kind: string;
  readonly service: string;
  readonly label: string;
  readonly hosts: string;
  readonly env: string;
  readonly standIn: string;
  readonly site: string;
  readonly username: string;
  readonly detail: string;
  readonly updated: string;
  readonly lastUsed: string;
};

export type SecretRequest = {
  readonly id: string;
  readonly conversation: string;
  readonly name: string;
  readonly service: string;
  readonly why: string;
  readonly host: string;
  readonly header: string;
  readonly prefix: string;
  readonly envName: string;
  readonly username: string;
  readonly label: string;
  readonly detail: string;
};

type SecretUse = {
  readonly id: string;
  readonly secret: string;
  readonly what: string;
  readonly result: string;
  readonly failed: boolean;
  readonly when: string;
};

type Secrets = {
  /** "starting", "ready" or "failed". */
  readonly status: string;
  readonly error: string;
  readonly secrets: readonly Secret[];
  readonly requests: readonly SecretRequest[];
  readonly uses: readonly SecretUse[];
  readonly services: readonly SecretService[];
};

type Backup = {
  readonly git: boolean;
  /** "off", "starting" or "on". */
  readonly status: string;
  readonly repo: string;
  readonly error: string;
  readonly versions: number;
  readonly synced: boolean;
};

/** An account the host signs in to, such as GitHub: "off", "starting", "waiting" (for `code` at `url`) or "on". */
export type Connection = {
  readonly id: string;
  readonly label: string;
  readonly status: string;
  readonly code: string;
  readonly url: string;
  readonly login: string;
  readonly error: string;
};

export type McpServer = {
  readonly id: string;
  readonly name: string;
  readonly url: string;
  readonly status: string;
  readonly signInUrl: string;
  readonly tools: number;
  readonly error: string;
};

type Trick = {
  readonly name: string;
  readonly title: string;
  readonly site: string;
  readonly params: readonly string[];
};

export type Routine = {
  readonly id: string;
  readonly name: string;
  readonly when: string;
  readonly instruction: string;
  readonly next: string;
  readonly last: string;
  readonly failed: boolean;
  readonly paused: boolean;
  readonly unread: boolean;
  readonly running: boolean;
  readonly asked: boolean;
};

/** "routine", "key" or "reply"; `conversation` is the one it opens. `at` grows with every notice. */
export type Notice = {
  readonly id: string;
  readonly kind: string;
  readonly title: string;
  readonly body: string;
  readonly conversation: string;
  readonly at: number;
};

type Flag = {
  readonly key: string;
  readonly label: string;
  readonly description: string;
  readonly on: boolean;
  readonly next: boolean;
};

type SharedApp = {
  readonly id: string;
  readonly name: string;
  readonly symbol: string;
  readonly shared: boolean;
};

export type MacFolder = { readonly name: string; readonly path: string };

/** A request the imp sent the person's Mac (host/src/mac/requests.ts). */
export type MacRequest = {
  readonly id: string;
  /** "list", "read", "write", "move", "folder" or "trash". */
  readonly op: string;
  readonly path: string;
  readonly to: string;
  readonly text: string;
};

/** A row of an app's data, by column. */
export type DataRow = { readonly [column: string]: string | number | null };

/** One row a draft of an app's data changes (host/src/apps/changes.ts). */
export type DataChange = {
  /** `<table>:<rowid>`. */
  readonly key: string;
  readonly table: string;
  readonly kind: "added" | "changed" | "removed";
  readonly before: DataRow | null;
  readonly after: DataRow | null;
  /** Why the imp made the write, in its words. */
  readonly reason: string;
  /** The row changed in the app after the imp drafted it: `before` is what the app holds now. */
  readonly changedSince: boolean;
};

/** A draft of an app's data, waiting for the person. */
type DataDraft = {
  readonly app: string;
  readonly name: string;
  readonly changes: readonly DataChange[];
};

export type Account = {
  /** "checking", "signedOut", "starting", "waiting", "signedIn" or "failed". */
  readonly status: string;
  readonly code: string;
  readonly url: string;
  readonly error: string;
  readonly email: string;
  readonly plan: string;
  /** "chatgpt" or "apiKey". */
  readonly kind: string;
  readonly baseUrl: string;
  readonly model: string;
  readonly models: readonly string[];
  readonly computer: Computer;
  readonly mac: {
    readonly folders: readonly MacFolder[];
    readonly requests: readonly MacRequest[];
  };
  readonly memory: Memory;
  readonly secrets: Secrets;
  readonly backup: Backup;
  readonly connections: readonly Connection[];
  readonly mcpServers: readonly McpServer[];
  readonly tricks: readonly Trick[];
  readonly routines: readonly Routine[];
  readonly notices: readonly Notice[];
  readonly flags: readonly Flag[];
  readonly assistants: readonly SharedApp[];
  /** The drafts of the apps' data waiting for the person; none while drafts are off. */
  readonly drafts: readonly DataDraft[];
  readonly introduceApps: boolean;
  readonly version: string;
  /** "selfHosted" or "cloud". */
  readonly edition: string;
  /** The email the person signed in to Imp's cloud with; "" on a host of their own, which no one signs in to. */
  readonly signedInAs: string;
};
