// Who a message in a conversation is from, written into its text. The model reads the message as it is, so the host
// says there what the person did not: that a routine started the run, or which app the person had open. The
// transcript shows only the person's own words, and memory's reflection learns nothing from a routine's run. Every
// line the host adds, and every reader of one, is in this file: a new kind of message changes only here.

// A message sent from the chat beside an app starts with a line naming that app, so the agent knows what "this" is.
// The transcript drops the line again: the person never wrote it.
const CONTEXT = /^\[Sent from the chat beside the [^\]\n]+ app\.\]\n\n/;

/** The message the agent receives when the person writes beside an open app. */
export const withAppContext = (
  text: string,
  app: { readonly name: string } | undefined
) =>
  app ? `[Sent from the chat beside the ${app.name} app.]\n\n${text}` : text;

// A message in a row's thread starts with a line naming the row and its app, so the imp knows which one thing it looks
// after there: one the person wrote in the thread, or an instruction handed to the row (Chats' `hand`). The transcript
// drops the line again.
const ROW = /^\[Thread for [^\]\n]+\]\n\n/;

/** A row of an app, as a thread names it: the app's name, the row's id in the app and its title. */
export type RowLabel = {
  readonly app: string;
  readonly row: string;
  readonly title: string;
};

const plain = (text: string) => text.replaceAll(/[\]\n]/g, " ");

/** The message the agent receives in a row's thread: from the person, or an instruction handed to the row. */
export const inRow = (text: string, row: RowLabel, handed: boolean) =>
  `[Thread for ${plain(row.title)}, row ${plain(row.row)} of the ${plain(row.app)} app. You look after this one row here, and nothing else: read its data with find_actions and run_action. ${handed ? "This instruction was handed to it, possibly with other rows, while the person may be away: do it, then answer in a few lines with what they should know, most important first. Ask the person before anything another person would see, and before anything destructive or irreversible." : "The person wrote this in the row's thread."}]\n\n${text}`;

// A routine's run starts with a line naming the routine and saying the person is away. The transcript shows only the
// routine's instruction, and memory's reflection skips the run, since the person said nothing in it.
const ROUTINE = /^\[Routine: [^\]\n]*\]\n\n/;

// A run that found nothing answers these words alone, so the person is not told about it (notifications/notifications.ts).
const NOTHING_NEW = "Nothing new.";

/** The message that starts a run of a routine. */
export const routineRun = (name: string, instruction: string) =>
  `[Routine: ${name.replaceAll(/[\]\n]/g, " ")}. It runs on its schedule while the person is away, and your answer reaches them as a notification: do it, then answer with what they should know in a few lines, its most important line first, or answer only "${NOTHING_NEW}" when there is nothing new. If it needs them (a key, a choice, anything destructive or irreversible), stop and say what you need.]\n\n${instruction}`;

/** Whether a routine's run answered that it found nothing new, give or take emphasis and the full stop. */
export const saidNothingNew = (reply: string) =>
  reply
    .replaceAll(/[*_`.!]/g, "")
    .trim()
    .toLowerCase() === "nothing new";

/** Whether the person's side of a message is a routine's run, which they did not write. */
export const isRoutineRun = (text: string) => ROUTINE.test(text);

/** What the person reads of a message: without the lines the host added to it. */
export const personText = (text: string) =>
  text.replace(CONTEXT, "").replace(ROW, "").replace(ROUTINE, "");
