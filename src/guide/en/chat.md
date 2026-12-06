---
title: Chat basics
summary: Sending, stopping, regenerating and per-chat overrides.
order: 2
---

# Chat basics

## Sending
- `Enter` sends; `Shift+Enter` inserts a newline.
- The composer grows to about eight lines, then scrolls.
- `Esc` closes the model or skills popover.

## Stopping and regenerating
While a reply streams the send button becomes **Stop**. Stopping keeps the partial text — it is a real message, not a discard.

**Regenerate** re-runs the last assistant turn. The previous reply stays in the message menu so you can compare.

## Per-chat overrides
The header shows the model, the token meter and the project chip. Each chat keeps its own:
- model and temperature override,
- system prompt (replaces the global one for this chat only),
- thinking setting and budget,
- session goal — a pinned instruction injected into every prompt,
- per-chat skill opt-outs.

## Tool calling
Chat and Agent each start with tool calling **off** and keep separate switches. In **Settings → Chat Behavior** you choose the default categories for new sessions — planning notes, story bible, chapters, projects, memory, modes and skills, Web, and MCP — and each chat's **Tools** menu can override that list or return to the desk defaults. The menu shows how many categories are on and which ones; Settings has a Reset defaults button for each desk. Only the enabled categories reach the model, and the main process refuses calls from disabled ones. **Web** research is itself a category, so turning it on also opts that desk into tool calling.

## Modes
Modes are optional and start **off**. Open the mode menu in the composer to choose Plan or Brainstorm in Chat, or Plan, Brainstorm, Write or Edit in Agent. A reply written in a mode gets a coloured divider in the transcript; a plain reply has none. Chat leaves the choice to you. The Agent can turn a mode on and move between modes itself as the work changes. Web research and tool calls appear in an **Activity** dock below the answer, never above it.

## Organising
- **Folders** group chats in the sidebar, separately for Chat and Agent. Click a folder to open it and use its `+` to start a chat inside; drag any chat onto a folder to file it, and onto the **Chats** header to take it back out.
- **Pin** keeps a chat at the top.
- **Rename** from the chat row or the header.
- **Quick switch** — `Ctrl+P` opens a chats-and-projects-only palette; type part of a title, project name or workspace and press `Enter`.
- Deleting a chat deletes its messages and attached files. There is no undo — export from [[settings:data]] first if the chat matters.

## What the model actually sees
Open [[settings:agentmd]] and press **Preview prompt** to inspect the exact system prompt for your next message: system, agent.md, project, memory, skills, goal, style, tools, attachments.
