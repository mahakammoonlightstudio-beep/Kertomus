# Kertomus demo film

A 31-second silent screen demo for the landing page, YouTube and the README.
It shows the three modes in one window: **Chat**, **Agent** and **Writing**.
The Writing scene now ends on a real 268-word chapter, so the film shows a
finished page.
Every frame comes from the five recordings in this folder. No generated footage,
no stock video, no voice-over.

| | |
| --- | --- |
| Master | `kertomus-demo.mp4` — 1920×1080, 30 fps, 31.0 s, no audio |
| Web copy | `../docs/kertomus-demo-720.mp4` — 1280×720, 1.2 MB |
| Poster | `../docs/kertomus-demo-poster.jpg` |
| YouTube thumbnail | `kertomus-thumb.png` — 1280×720, from the film + type. Rebuild: `bash video/build-thumb.sh` |
| YouTube text | [`youtube.md`](youtube.md) — title, description, chapters, 485 chars of tags |
| Render | `bash video/build-demo.sh` (ffmpeg 7 or newer) |

## Cut sheet

| # | Source | In | Len | On screen | Caption |
| --- | --- | --- | --- | --- | --- |
| 0 | `2026-12-10 20-51-04.mp4` | 7.6 s | 3.0 s | Library, *Continue writing* | ONE STUDIO — Three modes. |
| 1 | `2026-12-10 20-51-04.mp4` | 55.6 s | 4.6 s | Chat mode: plain answer, tool calling off | 01 / 03 CHAT — Any model. Any language. |
| 2 | `2026-12-10 20-55-28.mp4` | 46.0 s | 10.0 s | Agent mode: *Working with tools*, Read 6, then the two character profiles | 02 / 03 AGENT — It reads your Story Bible with tools. |
| 3 | `2026-12-12 21-57-32.mp4` | 13.0 s | 8.5 s | Writing mode: rephrase diff, *Replace chapter* clicked, chapter rewritten | 03 / 03 WRITING — Rephrase, then replace in one click. |
| 4 | `2026-12-12 21-57-32.mp4` | 58.0 s | 3.4 s | Same project, finished 268-word chapter | 03 / 03 WRITING — Your chapter. 268 words. |
| 5 | card | — | 5.0 s | Ink card: name, modes, platforms, URL | Try it at … |

Crossfades are 0.5 s. Top ink band with a gold label, Georgia headline and
Segoe UI subline — the same palette as `docs/site.css`. Three mode chips at the
top right light up for the active mode, so a viewer always knows where they are.
A thin gold bar at the bottom fills as the film plays, so a viewer can see how
long is left.

## Why this cut

- **Clear spine.** One mode at a time, named in the band and in the chips.
  A viewer can retell the film after one watch.
- **Proof, not claims.** The Agent scene shows *Working with tools* and the
  *Read* rows before the answer. The Chat scene shows the Tools panel with tool
  calling off, which is the real difference between Chat and Agent.
- **A reason to try.** The last five seconds give the name, the platforms, the
  price line (free and open source) and the URL.

## What the footage does and does not show

- **Shown:** Chat with a plain reply and tools off; Agent reading the project
  and the Story Bible with tools, then listing both characters; Writing with
  the AI editor rephrasing a paragraph, *Replace chapter* clicked, then the
  finished 268-word chapter.
- **Not shown:** the model writing a whole chapter from an empty page. The
  finished chapter comes from the editor's rephrase and expand steps, and the
  film says so with the word *rephrase*.
- The last Writing shot is a still of the finished chapter, held for 3 s before
  the card, so the page stays readable.
- **Language:** the Chat reply is in Indonesian. That is real footage and it
  matches the subtitle *Any language*.
- If you record new clips, change the in-points at the top of `build-demo.sh`.
  The captions, chips and card stay the same.

## YouTube upload

Upload `kertomus-demo.mp4`. Copy and paste:

**Title**

```
Kertomus — Chat, Agent and Writing in one window (31-second demo)
```

**Description**

```
Kertomus is a free, open-source, local-first AI writing studio for Windows,
macOS and Linux. One project holds the chat, the Story Bible, the outline and
the chapters. Bring any model: OpenAI, Anthropic, OpenRouter, Groq, Ollama,
LM Studio, or any OpenAI-compatible endpoint.

0:00 The library.
0:03 Chat: any model, any language, tools off until you allow them.
0:07 Agent: it reads the Story Bible with tools, then answers. Two characters,
     every detail, no copy-paste.
0:16 Writing: ask the AI editor to rephrase a paragraph, replace it in one
     click, and the chapter grows to 268 words. One project, one window.
0:27 Free and open source. No account. No telemetry.

Source: https://github.com/mahakammoonlightstudio-beep/Kertomus
Try it: https://mahakammoonlightstudio-beep.github.io/Kertomus/
```

Tags: `local-first`, `AI writing`, `story bible`, `writing app`, `Electron`,
`Ollama`, `open source`.

After uploading, add the link to `.film-note` in `docs/index.html` and
`docs/id/index.html`, and to the `## Watch it work` section of `README.md`.
