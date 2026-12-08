---
title: agent.md
summary: The rules that outrank styles, skills and memory.
order: 7
---

# agent.md

agent.md is your permanent instruction file. It has two lanes: **API AI** for cloud providers and **Local AI** for models running on this machine or your LAN. The lane follows the selected provider's Base URL, and a provider can also be marked **Local model host** in Settings → AI Providers, so a remote Ollama behind a tunnel or a domain still sends the leaner local file instead of the cloud one.

## What belongs there
- Voice and craft rules that apply to everything you write.
- Tool etiquette: read before write, ask before destructive edits.
- What the model must never do.

What does **not** belong there: story facts (story bible), reusable workflows (skills), one-off instructions (the message itself).

## Priority
1. System prompt and provider safety rules.
2. agent.md.
3. Project context.
4. Skills.
5. Reply style.
6. Memory.
7. Your message.

When two rules conflict the higher one wins; the model is told to say so in one line instead of silently picking.

## Editing
[[settings:agentmd]]: pick **API AI** or **Local AI**, edit, then **Preview prompt** to see the compiled result. **Restore default** loads that lane's shipped text, the API templates give you a novelist, editor or minimal starting point, and the counter shows characters and approximate tokens. The local lane ships short on purpose — every word is a prompt token on your own hardware — and leaving it empty sends no agent.md to local providers.

For a server that is not on localhost or your LAN (a tunnel, a domain in front of a home box, a remote Ollama), open Settings → AI Providers, tick **Local model host** on that provider, and save. The flag survives restarts and also makes Thinking off send `reasoning_effort` to that endpoint.

Both lanes keep their own draft when you switch tabs or sections; **Discard** throws the current draft away.

## Upgrades
The current API default is **v3**: evidence first, lean context, canon tools, memory policy, research citations and the rating contract. When a new version ships a better default, the app replaces the API agent.md **only if it still matches an old shipped text exactly** (v1 or v2). If you changed a single character, nothing is touched — a one-time toast tells you the default moved on. The local default is seeded once; after that it belongs to you.
