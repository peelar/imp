# Routines

A routine is an instruction the imp carries out on a schedule, such as "every weekday at 8, check my pull requests and put what needs me in my Todos". You ask for one in the chat, in your own words. The imp saves it with its `save_routine` tool (`host/src/routines/tools.ts`) and confirms it as a person would ("I'll check your pull requests every weekday at 8"). The app never says "routine": a routine is a thread of the imp's, listed under **Threads** in the sidebar by its name and when it runs, beside the threads of an app's rows ([Apps](apps.md#a-thread-for-each-row)).

## Where a run happens

Each routine has a conversation of its own, which its entry under Threads opens. Every run adds a turn to it: the routine's instruction, then what the imp found. You can reply there ("skip Linear from now on"), and the next run reads that, because it continues the same conversation. Above the conversation is the routine's schedule, its next and last run, and **Run now**, **Pause** and **Stop**, which deletes it.

A routine's entry under Threads is marked while it runs (cobalt) and when it has a run you have not opened yet (ink). The imp is told the run happens while you are away and that its answer reaches you as a [notification](notifications.md), so it puts the most important line first, and answers only "Nothing new." when there is nothing to tell, which sends none. If a run needs something from you (a key, a choice, or anything destructive or irreversible), it stops and says so in that conversation rather than guessing.

A run teaches the [memory](memory.md) nothing, since you said nothing in it. A reply you write in a routine's conversation teaches it as any chat does.

## When it runs

The schedule is five-field cron (minute, hour, day of the month, month, day of the week), read on the clock of an IANA time zone, such as `0 8 * * 1-5` in `Europe/Warsaw`. Without a time zone a routine uses the host's. Cron's ranges, steps and names work (`*/30`, `9-17`, `mon-fri`), and a schedule follows its time zone across daylight saving changes. Two runs of one routine are at least 15 minutes apart, so a routine cannot use up your ChatGPT plan.

The host keeps the routines in `DATA_DIR/routines.json` and their conversations with the others in `DATA_DIR/conversations.json` (`host/src/routines/routines.ts`, `host/src/routines/schedule.ts`). Every 20 seconds it looks for a routine that is due, and runs it once:

- **you are signed in**, with ChatGPT or an API key, and
- **the imp is idle.** It has one computer and one browser, so a routine waits while you are in the middle of a chat, and routines run one at a time. Run now puts a routine first in line.

A routine due while the host was down runs once when it is back, not once for every time it missed. A run the host restarted in the middle of carries on, since the agent is durable. A paused routine misses its times; resumed, it runs at its next one from then.

> [!NOTE]
> **Changing a routine.** To change a routine, ask the imp: saving one with the same name replaces its schedule and instruction. To stop one for a while, pause it in its conversation.
