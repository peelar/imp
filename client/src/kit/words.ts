// Words the shell and the apps both write: a count and its noun, and a moment as the person's clock says it.

/** plural(1, "todo") is "1 todo", plural(3, "todo") "3 todos"; `many` for a noun whose plural is another word. */
export function plural(n: number, noun: string, many = `${noun}s`) {
  return `${n} ${n === 1 ? noun : many}`;
}

const day = (at: Date) =>
  new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime();

/** "Today 14:05", "Yesterday", "12 Nov", or "12 Nov 2025" for another year. */
export function when(at: string | number | Date) {
  const moment = new Date(at);

  if (Number.isNaN(moment.getTime())) {
    return "";
  }

  const now = new Date();
  const days = Math.round((day(now) - day(moment)) / 86_400_000);

  if (days === 0) {
    return `Today ${moment.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
  }

  if (days === 1) {
    return "Yesterday";
  }

  return moment.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: moment.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
}
