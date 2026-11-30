# What Imp is exploring

Imp is an exploration, not a finished product plan. This page says what it is trying to find out, so the framing survives the threads and memos it came from.

## The question

What can an agentic app be? Not a better ChatGPT, and not only a better agentic development environment (ADE), but the next level after both: something closer to an agentic operating system, a working environment people spend their day in alongside their agents.

Imp explores the creative side of that question: what the environment looks like, what it holds, and how a person works in it.

## Where things stand

- **For people building software, the experience is clear.** They build in chats with coding agents, which use the computer, run things and check their own work.
- **For personal assistants, the experience is chat-shaped.** Bots such as OpenClaw do work on a durable computer, and you talk to them over chat, whether in WhatsApp or a native app. Chat limits what they're good for: light errands such as buying gifts or tickets, or a little research, but not serious work.

## The first bet: apps

The first thing Imp bet was missing is **apps**. A conversation ends, but an app stays: a screen you keep using, with its own data, which the imp builds for you and can also operate for you. Apps are how serious, recurring work gets a shape that chat can't give it.

Everything else Imp has (a computer of its own, memory, routines, the secrets vault, sharing apps with other assistants, dictation and meetings on the Mac) is in service of that environment, not of a better chat.

## Decided so far

- **Where the host lives.** By default, on the person's Mac, inside the Mac app. Imp's cloud is the glue: it connects the person's environments and carries Imp to the web, so the web and the desktop reach the same host. A host the person keeps is what lets the model be a guest, keeps approval outside the assistant, and lets what builds up leave with the person.

- **The client's stack.** Electron on the desktop, with the same React renderer served as the web app. Exact was removed in v0.31.0, so apps the imp builds are written in TSX, which models know well, and a preview no longer rebuilds the shell.

## What is still open

- **Who it is for.** Software developers or knowledge workers, including people who work around software. The audience is not decided. AGENTS.md's "Who Imp is for" describes the current product's choice, and this exploration may change it.
- **What the environment's main surfaces are.** Chat, a desk of finished and waiting work, a launcher, apps, or something else.
- **How the agent runs.** As Imp's own harness spending model tokens, or by orchestrating agent CLIs such as Claude Code and Codex that people already pay for.
