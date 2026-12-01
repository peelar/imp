// A draft of an app's data, above its screen: the rows the imp's writes would change, each before and after with the
// imp's reason, while none of it is live. Save puts in every row the app still holds as the draft found it; a row that
// changed in the app since stays here, marked, until it is saved again or put in anyway. Revert takes a row out, and
// Discard drops the draft (host/src/apps/changes.ts).
import { compile, str } from "@earendil-works/pi-schema";
import { Badge, Table } from "../../kit/blocks.tsx";
import { Button } from "../../kit/controls.tsx";
import { Callout, ErrorNote } from "../../kit/layout.tsx";
import { useShell } from "../../app/shell.ts";
import type { DataChange, DataRow } from "../../app/types.ts";
import { runOn, useCall } from "../../app/use-call.ts";

/** Whether a value is words, such as a title, rather than a number or a flag. */
const isWords = compile(str()).check;

/** A column that only numbers its row, which the person needs no reminder of. */
const isId = (column: string) => column === "id" || column.endsWith("_id");

/** A value as the person reads it. */
const shown = (value: DataRow[string] | undefined) =>
  value === null || value === undefined || value === "" ? "—" : String(value);

/**
 * The columns worth showing for a change: the ones it changes, or for a row it adds or removes, its words (a title, a
 * name), which say which row it is better than its numbers and flags do.
 */
function columnsOf(change: DataChange) {
  const row = change.after ?? change.before ?? {};
  const all = Object.keys(row).filter((column) => !isId(column));

  if (change.kind !== "changed") {
    const words = all.filter((column) => isWords(row[column]));

    return words.length > 0 ? words : all;
  }

  const differ = all.filter(
    (column) => change.before?.[column] !== change.after?.[column]
  );

  return differ.length > 0 ? differ : all;
}

/** A side of a change in words: each column it shows, by name when there is more than one. */
function side(row: DataRow | null, columns: readonly string[]) {
  if (!row) {
    return "—";
  }

  return columns.length === 1
    ? shown(row[columns[0] ?? ""])
    : columns.map((column) => `${column}: ${shown(row[column])}`).join(" · ");
}

const KIND = {
  added: { label: "New", tone: "success" },
  changed: { label: "Changed", tone: "accent" },
  removed: { label: "Removed", tone: "danger" },
} as const;

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

/** A change's row in the table: what it is and why, before, after, and its own actions. */
function changeRow(
  change: DataChange,
  {
    pending,
    run,
  }: {
    readonly pending: boolean;
    readonly run: (name: string, key: string) => void;
  }
) {
  const columns = columnsOf(change);
  const kind = KIND[change.kind];

  return {
    id: change.key,
    what: (
      <span className="s-stack s-gap-xs">
        <span>
          <Badge tone={change.changedSince ? "warning" : kind.tone}>
            {change.changedSince ? "Changed since" : kind.label}
          </Badge>
        </span>
        {change.reason !== "" && (
          <span className="t-small ink-muted">{change.reason}</span>
        )}
      </span>
    ),
    before: (
      <span className={change.kind === "changed" ? "ink-muted" : undefined}>
        {side(change.before, columns)}
      </span>
    ),
    after: side(change.after, columns),
    actions: (
      <Button
        disabled={pending}
        onPress={() => {
          run("appsChangesRevert", change.key);
        }}
        testId={`data-draft-revert-${change.key}`}
        variant="quiet"
      >
        Revert
      </Button>
    ),
  };
}

export function DataDraft({ app }: { readonly app: string }) {
  const { account } = useShell();
  const [act, acting] = useCall();
  const draft = account.drafts.find((found) => found.app === app);

  if (!draft) {
    return null;
  }

  const { changes, name } = draft;
  const since = changes.filter((change) => change.changedSince).length;

  const rows = changes.map((change) =>
    changeRow(change, {
      pending: acting.pending,
      run: (name, key) => {
        runOn(name, act(name, app, key));
      },
    })
  );

  return (
    <div className="s-app-card" data-testid="data-draft">
      <Callout tone="accent">
        <div className="s-stack s-gap-ms">
          <p className="t-body">
            {`Your imp drafted ${plural(changes.length, "change", "changes")} to ${name}. Nothing is live until you save.`}
          </p>
          {since > 0 && (
            <p className="t-body ink-muted" data-testid="data-draft-since">
              {`${plural(since, "row", "rows")} changed in ${name} after the imp drafted ${since === 1 ? "it" : "them"}. Before now shows what ${name} holds; save again to put the imp's version in.`}
            </p>
          )}
          <Table
            columns={[
              { key: "what", label: "Change" },
              { key: "before", label: "Before" },
              { key: "after", label: "After" },
              { key: "actions", label: "", align: "end" },
            ]}
            label={`The imp's draft of ${name}'s data`}
            rows={rows}
            testId="data-draft-rows"
          />
          {acting.error !== "" && since === 0 && (
            <ErrorNote message={acting.error} testId="data-draft-error" />
          )}
          <div className="s-inline s-gap-sm">
            <Button
              disabled={acting.pending}
              onPress={() => {
                runOn("appsChangesSave", act("appsChangesSave", app));
              }}
              testId="data-draft-save"
              variant="primary"
            >
              {`Save ${plural(changes.length, "change", "changes")}`}
            </Button>
            <Button
              disabled={acting.pending}
              onPress={() => {
                runOn("appsChangesDiscard", act("appsChangesDiscard", app));
              }}
              testId="data-draft-discard"
            >
              Discard draft
            </Button>
          </div>
        </div>
      </Callout>
    </div>
  );
}
