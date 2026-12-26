# Changelog

All notable changes to Kertomus are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project adheres to [Semantic Versioning](https://semver.org/).

## [1.3.8] — Unreleased

> Internal build: the new UI edition. Notes will be completed as the interface lands.

### Fixed
- **Chat Behavior Max tokens stays saved.** Reopening settings no longer resets the saved value to 64. `0` still means "follow the model's own ceiling", and any number from 0 to 200,000 is kept as entered.

## [1.3.7] — 2026-12-17

> The Revision Desk and Submission Kit edition. A book now gets an offline
> continuity audit, guided Agent passes and a standard manuscript DOCX, while
> Agent tools and Chat Behavior become clearer to use.

### Added
- **Revision Desk.** A new page in the Story/Chapters section (and Command Palette) audits the active project without calling a model: broken `[[Entry]]` wiki links, Story Bible entries never linked or mentioned, empty chapters, stale entry-to-entry links, and per-chapter entry usage bars. Each finding links straight to the chapter or the Story Bible.
- **Guided revision passes.** Pick a chapter and a pass — Line edit, Continuity, Pacing or Dialogue — and Agent receives a precise brief naming the project id and chapter id. It reads the chapter and Story Bible first, returns prioritized findings with before/after suggestions, and does not rewrite the chapter unless you ask. Agent tools switch on automatically when needed.
- **Submission Kit.** Projects gain a persistent synopsis and query letter (schema 20: `projects.synopsis`, `projects.query_letter`), edited from the Revision Desk with live word counts and an unsaved-changes badge.
- **Standard manuscript DOCX.** Export a Word manuscript from the Revision Desk or the Projects export menu: title page, Times New Roman 12 pt, double spacing, 1-inch margins, first-line indent, and each chapter on a new page. The builder lives in the main process with the existing ZIP writer — no new dependency. Beta (1.5 spacing) and ebook presets are also available in `electron/docx.ts`.
- **Explicit Chat Behavior actions.** Settings → Chat Behavior now has **Save changes**, **Reset to defaults** and **Restore original template** buttons. Auto-save still runs as you edit; Save confirms the settings rows are written, Reset asks first and restores every behavior default, and Restore template loads a short shipped house-rules template into the default system prompt.
- **Better Agent tool schemas.** Every tool and parameter now carries a plain-language description saying when to call it and what it returns. New `update_project` edits a project's title, pitch, context, genre, format, rating, targets, synopsis and query letter. `create_project` accepts genre, targets and submission fields; `read_project` returns them plus chapter word totals; `read_chapter` returns its word count.

### Changed
- **SQLite layout hardening.** Schema 20 adds the two submission columns and indexes for project/folder chats, Text Dump lookups, chapter versions by date and recently updated projects. The migration is additive only; existing rows, keys and chats stay untouched and the existing pre-migration backup still runs.
- **Tool errors tell the model what to do next.** Missing chapters and entries point to `list_chapters`, `list_projects`, `search_story` or `read_story_bible`; disabled categories say not to retry and to ask the user to enable the category; `update_project` with no fields lists the accepted fields. The Agent protocol now says to read before changing, use `append_to_chapter` for long prose, and never claim success without `ok: true`.
- **Studio polish.** Revision Desk is now composed as a compact masthead, a four-figure snapshot strip, an audit and Bible-usage spread, and full-width pass and Submission Kit sheets, with no horizontal overflow at any window width. Chat Behavior has one action bar with a single Reset, and the Temperature slider uses a token-coloured track and thumb instead of browser blue. Focus rings and scrollbars are consistent across themes, and page cards share a calmer radius and surface.
- **Navigation fixes.** The Story sidebar item now shows its active state, and Revision Desk is reachable from the sidebar, Command Palette, automations and position restore.
- **One story, repeated everywhere.** The hook "AI deleted your paragraph. Kertomus gives it back." now leads the README and website, appears on the app welcome screen and About page, and sets the package description, Product Hunt listing and social posts. The README gives Text Dump its own section so the promise has a concrete feature behind it.
- **Support is easy to find.** Home shows a support card with SociaBuzz, Saweria and PayPal; the sidebar has a permanent Donate button; Settings → Support opens on the donation card; About and Settings → About link Product Hunt; and the website adds a support band above the footer plus Product Hunt in the nav and footer.
- **1.3.7 site and docs.** The website, release archive, RSS feed, OG cards, Plugin API page, Security boundary, Linux key guide and fallback version strings report 1.3.7, with a 1.3.7 release announcement.

### Fixed
- **Story route active state.** The Story item in the sidebar never highlighted when open; it now follows the current route like every other item.
- **Chat Behavior readability.** Save, Reset and Restore original template sit together in one toolbar above the cards; the duplicate section Reset in the page header is gone.
- **Accessible, theme-safe Revision Desk and Chat Behavior.** Every Chat Behavior input now has a programmatic label, the Temperature slider has a 26px target, toggle switches grow to a 40×24px target, and the unsaved badge is a stable live region. Secondary text, severity labels, the slider fill and the Bible usage bars use scoped inks that clear WCAG AA contrast on all 15 themes, including Nord, Sepia and Sandstone.
- **Revision Desk layout and copy.** Bible usage no longer drops 18px below the audit panel at wide widths; long submission buttons, DOCX hint and toolbar actions wrap cleanly at narrow widths; placeholders show examples instead of instructions; error toasts name the next step.

## [1.3.6] — 2026-12-08

> The local-reasoning edition. Turning thinking off now reaches Ollama and
> every other local server, so a short prompt stops paying for a hidden
> minute of reasoning.

### Added
- **Local AI has its own agent.md.** Settings → agent.md now has two lanes, **API AI** and **Local AI**. A provider whose Base URL is loopback or on the LAN automatically uses the Local AI file, which ships with a lean prompt (a fraction of the cloud text) covering priorities, tool honesty and prose rules. The two lanes keep independent drafts, save and restore separately, and the context meter reflects the prompt that will actually be sent. Leaving the local file empty sends no agent.md to local providers instead of silently falling back.
- **Remote model hosts can be marked local.** A new **Local model host** switch on each provider applies the lean Local AI prompt and the `reasoning_effort` controls even when the Base URL is public — a tunnel, a domain in front of a home box, or a remote Ollama. Schema 19 adds `providers.local`; existing providers default to off, and loopback/LAN detection still works without the flag.
- **Local at a glance.** Chat shows a **Local** badge beside the model whenever the active provider is a local host, with the active agent.md lane in its tooltip; the model picker marks every local provider in its group header, and every provider card names the lane it sends — **API AI · full prompt** or **Local AI · lean prompt** — so the choice is visible before a message is written.
- **agent.md API v3.** The cloud lane gets a new default: evidence before assertion, context economy, canon tools, memory policy, research citations and the rating contract. The upgrade replaces **only** an exact v1 or v2 shipped default; a user-edited prompt, a deliberately empty API lane, and the Local AI file are left byte-for-byte untouched, with one notice when the default moves on.
- **A notice when a local server ignores Thinking off.** If Ollama or another local server streams reasoning after the switch was turned off, the chat shows a dismissible note explaining that the server may predate reasoning control and suggesting an update or a non-reasoning model, instead of quietly spending the same tokens again.

### Fixed
- **Settings stays readable on a narrow window.** Below 980px the settings navigation moves above the content instead of leaving a ~300px provider pane, so provider names and Base URLs are no longer clipped at 900px.
- **Thinking off reaches local models.** The OpenAI-compatible path never sent a reasoning control, so Ollama, LM Studio and llama.cpp kept thinking at their default even when the composer said **Mati** — a two-word prompt could spend a minute and most of the completion budget on a trace the user had explicitly turned off. Local endpoints now receive `reasoning_effort: "none"` when thinking is off, so the reply is the only thing generated.
- **Thinking levels mean something locally.** Choosing Low, Medium, High or Max now sends the matching `reasoning_effort` to a local server; Auto leaves the model's own default alone instead of forcing a level.
- **An older server cannot break the chat.** If a local build rejects the field as unknown or unsupported, the request is retried once without it and the answer still arrives. Hosted APIs are untouched: the field is only sent to loopback/LAN endpoints, where a non-reasoning cloud model could otherwise reject it.

## [1.3.5] — 2026-12-06

> The project-studio and planning-notes edition. A book gets a face before the
> first sentence, the Story Bible learns to read Markdown and moves into Writing,
> and Chat gets its own note-tool lane so plans survive the conversation.

### Added
- **Continue Writing.** The shelf and Home now open on the page that moved last: the latest chapter of the latest written book, not the newest empty project. One click lands on that exact chapter.
- **A first-run checklist.** Home shows three local steps — connect a model, start a book, write the first chapter — checked from live state and dismissible without an account or telemetry.
- **Empty pages with a next step.** Notes, Chapters, the Bible list and a project-less Flow board now share one empty-state shape with a primary action and an alternate route, instead of a dead end.
- **Project studio.** New Project is now a real dialog: title, genre, work type, content rating, planned chapters, planned words, a tagline, a premise and a cover image. The dialog shows a live cover preview, a format switch and a chapter stepper; the outline stays optional.
- **Covers that stay in the library.** A chosen PNG/JPG/WebP is validated by its magic bytes, capped, downscaled in the renderer and stored as a small data URL on the project row. No path can go stale and the library stays one portable file. A project without a cover gets a deterministic cloth-binding cover instead of a grey placeholder.
- **A project page, not a form.** Projects lists every book as a cover row, then opens the selected book as a cover, genre/format/rating labels, tagline, chapter and word progress, and actions to write, open the bible, open chapters, start a chat or export. Editing the details lives below, including change/remove cover.
- **A shelf with faces.** Writing's shelf cards show the cover, genre, chapter/word counts and a target progress bar, with a small colophon under the grid.
- **Story Bible Markdown.** Bible entries gain a Write/Preview switch: Preview renders headings, lists, quotes, tables, code and links with the same sanitizer and link hardening as chat. Attached reference files open in the shared preview modal, so a `.md` file renders as a document and `.txt`/other text stays monospaced; chips carry an MD/TXT/DOC badge.
- **The bible beside the page.** Writing mode's left rail now has **Chapters** and **Bible** tabs. The bible tab searches and filters by kind, reads an entry as Markdown, edits it in place, opens the full Story Bible, inserts a `[[Entry]]` reference at the caret, and sends the open entry to the AI editor as system context (shown as a removable chip).
- **Import in the rail.** The Bible rail has its own **Import** button. Markdown sections, plain TXT, JSON and CSV files open the same preview as the full Story Bible page, name their source files, skip titles the novel already has and write the rest into the open book without leaving the manuscript.
- **Writing polish.** The board header shows genre, format, word count, reading time and chapter/word target bars; the footer has an inline chapter status; **Focus** hides both side panels and the app rail, and exits with Esc; chapter rows carry a status dot.
- **Project metadata in SQLite.** Schema 16 adds `genre`, `target_chapters`, `target_words` and `cover` to `projects`, with 0/'' defaults for existing rows.
- **A searchable model picker, grouped by API key.** Chat, Agent, Writing and Story Agent share one picker: typing filters models, and every enabled provider keeps its own section so two keys never become one mixed list. The default-model picker in Settings → Models uses the same search.
- **General and Support settings.** Settings now includes a General page for language, interface scale, density and radius, plus a live studio snapshot. A separate Support page gathers the guide, troubleshooting, keyboard shortcuts, feedback address, donations and the local-first privacy note; About keeps the version, licence, data path and credential-vault facts.
- **A complete Chat Behavior page.** Voice, reply room, reasoning, memory, web research and composer habits each have their own card. Two real preferences join it: **Enter sends** (off makes Enter a newline and Ctrl+Enter send) and **Show draft estimate** for the token/word hint under the composer.
- **A sidebar you can close.** The rail has a close control and `Ctrl+B`; a focus toolbar takes its place with **Show sidebar**, **New Chat** in Chat/Agent, and **New novel/New Project** in Writing. The rail closes without changing the current desk; the focus toolbar's reveal control and `Ctrl+B` bring it back.
- **Writing Stats with a little more presence.** The page opens with a total-words sparkline for the last 14 days, a circular daily-goal ring, a labelled 90-day activity grid, and project rows with book marks, live counts and project streaks.

### Changed
- **Languages leave beta.** The language picker no longer appends “beta” to Japanese, Pirate English, 1700s English, Spanish or Hindi, and the Appearance beta notice is gone. The new project studio, writing rail, focus controls and Markdown reading are translated across the shipped locales; a rare untranslated advanced label continues to fall back to English without a badge.
- **The writing page reads like a page.** The manuscript is set in a serif face on a warm sheet with a wider measure, and project metadata sits above it instead of a generic “Writing” heading.
- **What's New and the README** describe the project studio, the reading bible and the language graduation; the install assets are named `Kertomus-1.3.5-*`.

### Fixed
- **A missing cover no longer leaves a hole.** Generated covers are deterministic per title, so the same book keeps the same cloth and initials on the shelf, in the picker and on the project page.
- **Unsafe cover files are refused.** The image picker only accepts granted paths, real raster magic bytes and files under 5 MB; the renderer never receives a filesystem path to embed.
- **The bible no longer pulls you out of the draft.** Reading, searching, editing and importing entries happens in Writing's left rail; only “Open in Story Bible” leaves the desk.
- **Ollama and other local servers can use tools again.** The OpenAI-compatible path sent every tool schema as `input_schema` (the Anthropic spelling), leaving `parameters` undefined. Ollama and llama.cpp build a tool-call grammar from that field, so any request with tools enabled failed with HTTP 500 `JSON schema error at #: properties must be an object`. Tool definitions now ship `parameters`, zero-argument tools carry an explicit empty object schema, properties missing a `type` are repaired, and a server that still refuses a schema retries once without tools instead of losing the reply.

### Planning notes and Chat isolation

> Chat gets its own lane — two note tools instead of the Agent loop — and the
> plans and brainstorms it produces become notes that Agent and Writing read
> before they work.

#### Added
- **Planning notes.** A new **Notes** page keeps the Plan and Brainstorm replies from Chat as editable notes. Each note has a kind, a title, a project and a prompt toggle, and can be created by hand as well. A note outlives the chat it came from.
- **Chat's own tool lane.** When tool calling is on, Chat advertises only `save_note` and `read_notes`; the Web switch adds `web_search` and `web_fetch` without bringing the rest back. The main process refuses every other tool name, so a hallucinated `create_story_entry` cannot write from Chat even though it was never offered.
- **Tool calling is opt-in per desk, with categories per chat.** Chat and Agent each have their own switch, both off by default. Settings → Chat Behavior sets the default category list for new chats, and each chat's **Tools** menu can override it or reset to the desk defaults. Categories include planning notes, story bible, chapters, projects, memory, modes and skills, Web and MCP; only the enabled ones are advertised to the model and accepted by the main process. The menu shows a live category summary; each desk has a **Reset defaults** button in Settings, and the active chat's override can be reset there too. **Web research** turns its desk on automatically because search and fetch are themselves tools.
- **Modes are a menu, off by default.** Chat offers Plan and Brainstorm; Agent adds Write and Edit. A reply written in a mode carries a coloured transcript divider, while a reply with no mode stays plain. The Agent can switch a mode on and move between modes itself as the task changes. Tool and web-research logs now sit below the reply in a separate Activity dock, and a live thinking trace has an elapsed timer, pulsing orb and animated status.
- **Notes in Agent and Writing.** Notes marked **Use in Agent & Writing** ride in those desks' system prompts as a bounded 8,000-character block, with a truncation marker when a note does not fit. The block says explicitly that notes guide the work but are not story canon.
- **Automatic capture that can be overridden.** A successful Plan/Brainstorm reply updates that chat's running note. Editing the note in the Notes page turns it into a manual note that auto-capture never overwrites, and a structured note written by the model through `save_note` wins over the plain reply.
- **Chat ↔ Notes links.** Every note remembers the chat that wrote it. The note button in the chat header counts that conversation's notes and opens Notes filtered to it; a linked note offers **Open chat** to return to the exact session, and a note created while filtered joins that chat. Deleting a chat detaches its notes instead of deleting the plan.
- **Save any reply.** Every assistant reply in Chat has a **Save to Notes** action. It opens a small dialog with the extracted title, the note kind and a preview of the body, and stores the whole reply as a new manual note linked to that chat. It never touches the running Plan/Brainstorm note, and later replies never overwrite it.
- **Notes export and import.** **Export JSON** writes a versioned, re-importable bundle; **Export Markdown** writes one readable document. **Import** accepts a bundle, a bare array, or a Markdown file — either this app's own export or plain Markdown, which becomes a single plan note titled by its H1 (or the file name). It de-duplicates against the library and within the file, caps titles, bodies and count, and reports what it skipped. A chat filter scopes the export.

#### Changed
- **Schema 15 adds the `notes` table.** Existing libraries migrate through the usual ordered runner, taking the `.v14.bak` backup and the pre-migration Time Machine snapshot first. Chats, chapters, keys and snapshots are not rewritten.
- **Schema 17 adds per-chat tool categories.** `chats.tool_categories` stores a JSON override or NULL to inherit the desk default, so a category choice survives a restart without rewriting other chats. The migration takes the usual `.v16.bak` backup and Time Machine snapshot first.
- **Schema 18 adds per-reply modes.** `messages.mode` stores the mode a reply was written in for its transcript divider, and the migration clears the old implicit `write` default on chats so modes start off. It takes the usual `.v17.bak` backup and Time Machine snapshot first.
- **The hidden tools switch became two visible choices.** Tool calling used to be forced on in both desks. It is now an explicit opt-in per desk, with master switches and real category grids in Settings and the composer. Chat still stays inside its note lane when enabled; Agent gets only the categories it was granted, and an individual chat can keep its own category override.
- **Release surfaces describe this build.** What's New, the About note, the README install table, the English and Indonesian landing pages, SECURITY, the plugin API note and the release-key example now point at 1.3.5. Install assets are named `Kertomus-1.3.5-*`.
- **A shorter changelog jump.** The compare link now runs from v1.3.1 to v1.3.5.

#### Fixed
- **The rail fell back to Chat.** Flow and shared pages (Notes, Stats, Guide, a project) are not Chat screens, but the sidebar derived its workspace from the route and defaulted to Chat. Flow lost its own nav entry and Agent sessions were replaced by Chat's. The rail now remembers the desk, treats Flow and Story Agent as Agent pages, and keeps the desk a shared page was opened from; Home still shows Chat.
- **Ask AI took story work to Chat.** Story Bible, Chapters, Flow and Stats handed their prompts to Chat, which no longer has story or chapter tools, and pulled the user out of the page. Those actions now open the Agent desk — reusing the active Agent session or starting one — where the tools they ask for exist.
- **The Chat tool leak.** Chat inherited the Agent tool list whenever the global tools setting was on, so a plain conversation could create projects and chapters. Tool definitions and execution are now scoped by workspace, with a second check in the main process.
- **Stale version strings.** Anything that still fell back to `1.3.1` — MCP, the HTTP user agent, About and the website — now reports the running release.
- **Documentation drift.** No release document still calls 1.3.1 the current build.

> The seventh shelf remains unlisted. Some plans are better kept.

## [1.3.1] — 2026-11-16

> The Kertomus edition: a new name and mark, three real desks, two signature
> themes, more voices, signed Linux builds, and one story that is not in the
> catalogue. This release also carries the rooms pass — Settings remembers where
> you came from, Writing grows a novel tree, and Agent and Writing get their own
> front doors instead of sharing Chat's greeting.

### Added
- **The novel tree in Writing.** The Writing rail now lists every novel and opens each one to its chapters and its conversations. A chapter click lands on that chapter in the board (not merely the novel's first page), and both a new chapter and a new conversation can be started from the row.
- **Writing's shelf.** With no novel selected, Writing opens a shelf of books with chapter and word counts, the last chapter touched, and a single New novel action — instead of an empty board with disabled controls.
- **The Agent bench.** Agent's empty state is now a workbench: tool/skill/MCP status, links to the story planner and flow board, and recent Agent sessions. Chat keeps its story-starter welcome; the two desks no longer share a greeting.
- **Japanese (beta).** 565 UI strings cover navigation, chat, the composer, writing, chapters, the Story Bible, projects, statistics, settings, appearance and every confirm/toast — with full-width punctuation and Japanese sentence order rather than literal word-for-word English.
- **Pirate English (beta).** A complete 565-string voice for the same surfaces: yarns instead of chats, the Ship's Bible, chests for folders. Plain English is kept wherever a joke would make a control ambiguous (API keys, tokens, EPUB), and `<html lang>`/EPUB metadata stay `en` because Pirate is a voice, not a language.
- **English, 1700s (beta).** A second joke locale after Pirate. It is derived from the entire English dictionary through a light archaizer, with the controls (navigation, writing, settings, confirms) written by hand. `API key`, `token`, `EPUB` and other technical words stay modern, and `<html lang>`/EPUB metadata stay `en`.
- **Spanish and Hindi grow up.** Both locales went from 429 to 601 strings: exports, variants, chapter linking, Story Bible attachments and import, project formats and ratings, revision history, appearance typography, the command palette, database cards and the new 1.3.1 strings are translated instead of falling back to English.
- **Writing sprints.** The manuscript desk gains a sprint control: 10, 15, 25 or 50 minutes, a countdown in the board, a live word delta from the moment the sprint started, and a toast with the final count. Nothing is locked and no chapter is modified by the timer.
- **The Seventh Shelf.** A hidden short story: type `kertomus` while no input has focus, or use the single line at the bottom of About. It touches no data and unlocks nothing.
- **GPG-signed Linux releases.** The release workflow signs every AppImage and tarball with a maintainer key when `LINUX_GPG_PRIVATE_KEY` is configured, and publishes per-architecture `SHA256SUMS-linux-x64|arm64` with clearsigned `.asc` manifests. Without the secret the release is unchanged and unsigned.
- **Language picker metadata.** Locales are now labelled in their own script, beta status is driven by one exported helper, and the guide/document language mapping handles Japanese and Pirate explicitly.

### Changed
- **OpenPlot AI is now Kertomus.** The wordmark, app mark, window and menu titles, About plate, package name and installer ID (`studio.kertomus.app`) all follow the new identity. The Kertomus logo and banner shipped in `build/` are now the app icon set, the About header and the repository social card.
- **Your existing profile follows you.** Electron derives its user-data folder from the app name, so the rename would have opened an empty studio beside every existing chat, chapter and key. On first launch 1.3.1 copies the old `openplot-ai` profile into the new folder once (copy, never move), refuses to merge two studios, and falls back to the legacy folder if the copy fails. `OPENPLOT_DATA_DIR` profiles are never touched.
- **The default library file is renamed too.** `openplot.db` becomes `kertomus.db`, together with its WAL/SHM sidecars and its Time Machine snapshot folder. A library the user named is left exactly as it is; if the rename is blocked, the app keeps reading `openplot.db` instead of starting a second, empty studio.
- **A default theme with an opinion.** `system` now resolves to **Scriptorium** on a dark OS and **Parchment** on a light one: warm ink, cream paper and bookbinding gold. Every older theme stays selectable, and the Appearance section gained a one-click **Use the studio palette** preset.
- **Accent text is derived, not guessed.** `--accent-ink` is mixed from the accent and the theme's text colour at run time, and primary-button ink comes from a computed `--on-accent`. A user who keeps the old violet accent, or picks gold, now gets readable labels in both dark and light themes instead of one hard-coded ink per theme.
- **Settings is a detour, not a destination.** Opening Settings from Chat, Agent or Writing remembers the desk; the Back control returns there and names it. While Settings is open, the sidebar keeps that desk's sections visible instead of collapsing to Chat.
- **Copy got a human pass.** The welcome subtitle, the story-starter cards, the writing empty states, the model/provider hints and the new desk copy now speak like a person. The old “local-first AI studio for chatting and story-building” paragraph is gone.
- **Writing chapter names** are localized (`Chapter {n}` / `Bab {n}`) instead of hard-coded English.

### Fixed
- **Agent and Writing settings went back to Chat.** `navigate()` overwrote the route with no memory of its origin, and the sidebar computed its workspace from the Settings route itself. Both now use the remembered desk.
- **Writing's sidebar changed under Settings.** Because the rail saw `settings` rather than `write`, it swapped the novel tree and Writing actions for the Chat tree at the exact moment the user was trying to change a setting.
- **Stale version strings left the app.** The MCP handshake advertised `1.2.3` to every server and the web-research user agent advertised `OpenPlotAI/1.3.0`. Both now read the running app version (`app.getVersion()` through `KERTOMUS_APP_VERSION`) and fall back to `1.3.1` only in headless tests.
- **EPUB language tags.** A book exported from a Japanese profile was tagged `en`; `ja` is now accepted, while Pirate (a voice) correctly exports as English. The whitelist still refuses arbitrary strings.
- **Untranslated chrome.** The native “new project” prompt and new-chat titles were hard-coded English; both now read the live language store. The sidebar's rename and clear-search controls have real labels instead of English-only `aria-label`s.
- **Portable export fallbacks** used `openplot` as the filename stem; they now use `kertomus`.
- **Documentation drift.** The in-app guide's thinking article, the About release note, the What's New cards and the README now describe 1.3.1 rather than 1.3.0.

### Documentation
- README gains the 1.3.1 section, the new install asset names, the profile-migration boundary, the release-key fingerprint and direct handbook links; the changelog, SECURITY, CONTRIBUTING, PLUGIN_API, landing pages and handbook use the Kertomus name. The bilingual website is rebuilt around the new banner.

> There is a seventh shelf. We will not be explaining that.

## [1.3.0] — 2026-11-12

### Added
- **Separate libraries, with a universal legacy path.** Settings → Data lists every SQLite database in the profile, shows its schema and size, and switches with a restart. A new library starts empty; Import copies a `.db` without touching the source. Every older schema is migrated on first open with a `.v<n>.bak` backup, while a database from a newer app is refused instead of being modified.
- **Library Time Machine.** Each library keeps up to 12 whole-file snapshots in `snapshots/<library>/`: automatically before a schema migration, an import, a reset or a restore, plus one daily and any manual copy. Settings → Data lists them with time, size and schema; Restore confirms, saves the current state first, then restarts into the chosen snapshot. An older snapshot migrates on restore, and snapshots never cross libraries.
- **Skill categories and an inspector.** Skills now belong to Chat, Agent or Writing; the picker can filter by category, and clicking a skill opens a right-hand panel with the full instructions, on/off, edit, duplicate, export, delete (or reset for builtins). Categories are additive metadata on the existing per-chat `/skill` activation.
- **Skill Lab.** The skill inspector previews the exact block added to the system prompt, estimates characters/tokens, shows the active set's 12,000-character budget and its truncation risk, flags duplicate/overlapping instructions and possible tensions (shorter vs longer, rewrite vs preserve, ask vs don't ask, formal vs casual), and can switch the skill on for the chat that is currently open. The composer picker now puts the Chat or Agent desk's skills first and folds other desks without hiding an active skill, and the Writing AI editor uses the globally enabled Writing skills (with a count in its header).
- **Revision Timeline.** One line for the whole manuscript: saved chapter snapshots and displaced passages from AI edits, newest first, grouped by day and filterable by chapter or kind. Open an entry for a word-level before/after diff and restore it — a snapshot restore first saves the current text, so it is undoable — or copy either side. Reachable from the Chapters header, each chapter's History button, and the Writing board.
- **Portable library export.** Settings → Data → **Export portable copy** writes the whole studio — chats, projects, story bible, chapters, attachments, prompts, styles, skills and settings — as one `.db` to any folder. Import it on another machine and open it; provider API keys and stored plugin/MCP approvals are stripped because they belong to the machine that made the copy, and Time Machine snapshots stay local.
- **Custom interface appearance.** Settings → Appearance gains a font picker (system, serif, rounded, monospace or a custom CSS font stack), whole-UI zoom, comfortable/compact density and a corner-radius control. Preferences are stored locally and applied immediately.
- **System-aware theme by default.** New and unset profiles open in Light Paper on a light OS and Dark Classic on a dark one; an explicit choice still wins and **System** stays selectable. The README screenshots were recaptured in light mode for a truthful first impression.
- **AppImage delta updates.** Every Linux AppImage release ships a matching `.zsync` file generated by the release workflow, so AppImageUpdate can download only the changed blocks.
- **Quick switch in the command palette.** `Ctrl+P` opens a chats-and-projects-only palette from anywhere: every chat is searchable (not only the recent 30), results name their project/workspace, the current chat and project lead the list and are marked, and Agent sessions open in the Agent workspace instead of Chat.

### Fixed
- **A failed startup can no longer leave a windowless process.** Database errors open an actionable window with the data folder, a safe backup-and-reset path, and the reason; a renderer that never paints is revealed by a fallback, and a second launch restores or recreates the main window.

### Security
- **The web-search key is now a real secret.** It is encrypted with the OS credential vault when available, migrated from legacy plaintext on boot, redacted from every `getAllSettings` reply, and represented to the UI only by `webSearchHasKey`. Clearing the field stores an empty value, not an encrypted blank.
- **DNS rebinding is closed for web research and images.** `web_fetch` and the remote-image proxy check every DNS answer at connection time and pin the socket to the public addresses they validated; a public name that resolves to loopback, a private range or `169.254.169.254` is refused. Redirects repeat the check.
- **Remote images are bounded while streaming.** The proxy stops at 5 MB as the body arrives instead of buffering an unbounded `arrayBuffer()`, keeps the 15-second deadline, and still accepts raster types only.
- **Attachment reads resolve symlinks first.** The real target is checked for secret shapes, the app's private root and the grant, and the read goes through an open descriptor with `O_NOFOLLOW` where available. Windows and macOS case folding now match.
- **Portable copies carry data, not credentials.** Provider keys, the web-search key, MCP environment objects and stored execution approvals are removed or emptied before the `.db` is written.
- **DOMPurify is pinned to 3.4.17+**, clearing the production audit advisory; the security suite grew to 51 checks for DNS answers, encrypted settings, renderer redaction, symlink escapes and export stripping.

### Documentation
- README, SECURITY, CONTRIBUTING, PLUGIN_API, the landing pages and the generated handbook now describe 1.3.0: separate libraries, Time Machine, portable export, quick switch, Revision Timeline, Skill Lab, the current plugin hooks and the actual secret/export boundaries.

## [1.2.5] — 2026-11-02

> The “quiet studio” patch: the app opens on Home, tools stop pushing the answer
> around, and the two switches people asked for (web research, version arrows)
> finally behave the way they look.

### Added
- **Stored approvals you can see and revoke.** Settings → Plugins and Settings → MCP now list every plugin/MCP approval with what it belongs to, flag approvals whose code or command changed since the approval and rows that no longer exist, and revoke one in place. Revoking takes effect immediately: the plugin is unloaded and the MCP server is stopped, and the next run asks again.
- **Remote Markdown images are fetched by the main process.** `img-src` stays `'self' data: blob:` and `connect-src` stays `'none'`: the renderer swaps a remote `src` for a `data:` URL returned by the main process, which accepts only public http(s) hosts, refuses loopback/private/metadata addresses and credentials, re-checks every redirect, rejects SVG, and caps a fetch at 5 MB / 15 s.
- **Home instead of your last chat.** Launching the app lands on Home — a greeting that follows the clock, a rotating opener, recent chats, project progress and the live model-health strip — instead of reopening whatever chat was last active.
- **Web research without agent mode.** A **Web** switch in the composer gives the open chat the `web_search` and `web_fetch` tools. It is independent of agent mode, so a plain chat can look something up without handing the model the whole create-everything loop.
- **A tool log under every reply.** Tool calls became one collapsed line (`Tools used · 4`) that opens into stacked, readable steps with the created titles and any failures — no more chips above the answer, no sideways growth, and the panel folds away when the run ends.
- **Web research has its own terminal.** `web_search` and `web_fetch` no longer share the agent panel: they get a separate box with a title bar, a `$` gutter and one line per call, so a reply that both searched and created chapters shows two distinct panels.
- **Tool detail survives a reload.** Each reply stores its tool steps (bounded: 40 rows, 200 characters each) in a new `messages.tools_json` column, so reopening a chat explains what the run did instead of only counting it.
- **Chapters got a progress strip.** Percentage finished, draft / revising / done counts, total words and the average per chapter, using the same strip as the Story Bible.
- **A tier next to every model.** Settings → Models shows S/A/B/C beside each model, derived from the resolved context window and reasoning support; an unknown context never earns a high tier.
- **Replies are no longer cut at 4k.** Setting **Max tokens** to 0 means "follow the model's own ceiling" (family table, hard-capped at 32k), and the Edit-model modal spells that out.
- **A security suite inside `npm test`.** `scripts/security-test.mjs` attacks the compiled main-process code: address and protocol guards, SQL identifier injection, prototype pollution, hostile payload types, NUL bytes, a 10,000-row tool-step flood, and storage growth over 2,000 messages including compaction.
- **Attachment reads are grant-based.** `files:read` only accepts paths the app's own picker returned or the user just dropped (30 minutes), and refuses secret shapes — `.ssh`, `.aws`, `.gnupg`, `.kube`, `.env`, credential stores, `id_*` keys, `.pem`/`.key`/`.pfx`/`.kdbx` — even when granted. A single XSS can no longer read a private key through the attachment path.
- **A real XSS test that boots the app.** `scripts/xss-test.mjs` writes hostile markdown (script tags, `onerror`, `javascript:` links, iframes, SVG handlers, inline styles) straight into the database, opens the chat, and asserts against the live DOM: nothing executed, no handlers or unknown attributes survived, no `javascript:` URLs, no iframes, styles stripped, legitimate links hardened with `target=_blank rel=noopener`, and hostile tool-step detail escaped as text.
- **Deterministic fuzz for the importers.** `scripts/fuzz-test.mjs` throws 400 random documents plus hostile JSON/CSV/markdown at the Story Bible parsers with a time budget and a result contract. It found two real bugs, both fixed: `normalizeKind('__proto__')` returned an inherited member instead of `null`, and deeply nested JSON overflowed the stack instead of yielding no entries.
- **`web_fetch` refuses your own network.** Loopback, private ranges, CGNAT, link-local metadata (169.254.169.254), decimal/hex/shorthand IP spellings and single-label intranet hosts are rejected before a socket opens — and every redirect is re-checked, so a public URL cannot bounce to `127.0.0.1`. The only bypass is the test-only `OPENPLOT_WEB_ALLOW_LOCAL=1`, read once at load so the app can never enable it.
- **Story-bible context without tools.** A chat bound to a project now receives that project's canon even with agent mode off, capped with an explicit “N more entries” marker so the model asks instead of inventing.
- **Three more themes** — Gruvbox, Catppuccin and Sandstone — and the Plan / Brainstorm / Write switch got its own framed box.
- **A reset that explains itself.** Settings → Data now lists what a reset destroys and the current row counts before you reach the confirm dialog.

### Changed
- Version arrows for prompt edits and reply restarts moved **below** the bubble and use theme surfaces instead of the accent colour; the message actions stay faintly visible instead of only on hover.
- **Each working mode owns a fixed colour** that survives an appearance change: Plan is gold, Brainstorm drifts through a soft rainbow (`hue-rotate`, composited, off under reduced motion), Write is deep emerald. The active label paints its own mode colour, so the text is always read against the colour it actually sits on.
- **Markdown is cached.** Re-rendering a transcript (switching chat, returning to a tab, stepping between reply versions) reuses parsed HTML — 220 messages dropped from ~22–34 ms to ~0.1 ms after the first pass, in a bounded LRU (240 entries / 6 MB).
- **Long agent runs stay cheap.** The tool panels render the newest 40 steps with a `+N` marker instead of every row, so a 400-call run no longer builds 480 rows on each stream update.
- **Accent is a fill, not a text colour.** A new `--accent-ink` token carries accent-coloured labels: 6.76:1 on a dark panel and 6.72:1 on light paper, where the raw accent measured 4.24:1 and 4.35:1. Fills, icons, borders and focus rings keep the original accent.
- **Overlays are audited on their own surface** — prompt menu, model popover, skills popover and command palette across five themes (20 checks), because a chip that passes on the page can fail on a menu.
- **Hostile input cannot crash the database layer.** `handleDb` accepts a null payload, NUL bytes are stripped on write instead of truncating the row, and junk or 10k-row tool-step arrays are bounded and never throw on read.
- Welcome refreshes relative times and the health strip in place once a minute — no reload, no flash.

### Fixed
- **The first Escape on a dialog is no longer swallowed.** Dialog focus and its Escape/Tab handling moved from passive effects to layout effects, so the window is listening as soon as the dialog paints; focus is also placed on commit instead of after a 30 ms timeout, and a dialog keeps focus when a background editor remounts.
- **Pressing Validate no longer wipes the API key.** Validation saves the provider first, and a store refresh preserves the name, endpoint and key you are still typing.
- Dense settings cards gained breathing room (provider cards, key validation, model status rows).

## [1.2.3] — 2026-10-27

> This is the “Studio UX” release: the version number says patch, the payload is a
> rebuild of the studio’s ergonomics — plus the two extension features that were
> originally deferred (the MCP bridge and automations v2), which shipped in the same
> release. Implementation plan:
> [`docs/superpowers/plans/2026-10-26-v1.2.3-studio-ux.md`](docs/superpowers/plans/2026-10-26-v1.2.3-studio-ux.md).

### Added
- **Files that live in the chat.** Attaching a file now puts a card with its name and size above the composer; click it to read the content before sending. After send, the cards stay in the transcript, click one for a popup with the full text, copy and download. Files are stored with the message (8 per message, 256 KB each, 1 MB per message), survive restarts, and are deleted with their message or chat.
- **An in-app guide.** A bundled, searchable handbook (English and Bahasa Indonesia) covering chat, files, models and cache, thinking, skills, `agent.md`, the Story Bible, chapters, flow, stats, export, settings, plugins, MCP, privacy, troubleshooting and every shortcut — reachable from the sidebar, the command palette, `F1` and contextual help buttons. Plus a “What’s new” card on the first launch of a new version.
- **Thinking only where it exists.** The thinking control is driven by the model’s capability (probed once, remembered): reasoning models show the toggle, budget and their trace with a “thought for…” duration; models without reasoning hide the control (a preference can keep the plain on/off switch) and never receive thinking parameters; unverified models say so instead of guessing.
- **Smart model configuration that reports memory.** The model card now states context window, max output, reasoning support, and prompt-cache capacity (“up to ~N tokens, automatic / explicit breakpoints / unknown”), plus the cached tokens your last reply actually reused. Anthropic requests use `cache_control`; OpenAI, DeepSeek and Gemini caching is picked up from provider usage. Cached tokens are stored per message and summarized in Settings → Usage.
- **Skills v2.** Six builtin skills ship with the app (Continuity Guardian, Prose Polisher, Dialogue Coach, Pacing Analyst, Beta Reader, Worldbuilding Architect), seeded idempotently so upgrades never duplicate or overwrite edits. **Adding a skill creates it disabled**: it does nothing until you press **Enable**. Skills get descriptions, a card grid with labelled switches, a template gallery, duplicate, import/export and a reset-to-builtin action, plus a per-chat opt-out in the composer.
- **A rewritten `agent.md`.** A structured default (instruction priority, tool protocol, memory policy, writing standards, response format, safety) replaces the ten-line persona. Existing edits are never overwritten; only an untouched v1 default upgrades, once, with a notice. The editor gains a compiled-prompt preview, templates, a token counter, unsaved-changes protection and “Restore default”.
- **Settings that explain themselves.** 14 sections grouped into six areas with a global settings search, a Simple/Advanced switch (advanced reveals top-p, thinking budget, probe details and the Extend group), capability-aware model table, per-section reset, and a guided Smart setup flow (preset → key → fetch models → verify → default).
- **A motion system.** GPU-only micro-interactions built on shared tokens — route fade, modal and popover entry, toast slide-up, the newest message bubble only, disabled-toggle and nav transitions, file-card hover lift — with a Motion setting (follow the system / always / reduced) and a `prefers-reduced-motion` kill switch. Only opacity and transform animate.
- **A chat that shows its state.** Model chip with capability dots and a context meter, message actions (copy, edit, regenerate any turn, save to chapter), cached/token chips, localized empty and error states, and a welcome screen with quick starts and recent chats.
- **The MCP bridge.** Enabled stdio servers are spawned after the window is ready, handshaken (`initialize` + `tools/list`) and exposed to the model as `mcp__{server}__{tool}` when agent tools are on. Startup gets 10 s, a call 30 s, a response line 1 MB and a result 20,000 characters; every child is killed on quit, restart or a failed start. Settings → MCP shows a live status dot, tool count, last error, restart and a 300-line log, and warns that a definition is an arbitrary local command.
- **Automations v2.** Seven triggers (`app:ready`, `chat:new`, `chat:send`, `message:new`, `chapter:saved`, `project:created`, `skill:enabled`) and nine actions (toast, window flash, log, save/clear memory, open page, new chat, open URL, apply skill). Each row shows its last run and a session history, **Test** runs only that row, and guards stop self-triggering chains and chains deeper than two levels.
- **A palette that reaches more.** Models (grouped by provider, with a thinking hint) can be switched from `Ctrl/Cmd+K`, skills toggled, and every registered plugin command run — alongside guide articles, settings sections, exports and theme cycling.
- **A prompt library you can carry.** Export your prompts to a JSON bundle and import someone else's: entries are validated (title + template required), categories normalised, duplicates skipped by title+category, and the batch capped at 500. Any prompt can be duplicated, the insert preview expands the first `{placeholder}` live, and each row counts how often it was used in the open chat.
- **Styles you can fork.** A builtin style can be duplicated into an editable custom copy, and the styles list shows each style's first line so similarly named ones are distinguishable.
- **Small review wins.** About shows a dismissible “new in this version” card (per version), and the window title shows the active chat when nothing is unread — unread count still wins.

### Changed
- **Versioned database migrations.** `PRAGMA user_version` with an ordered migration list, a one-time `.bak` before the first change, an in-memory rollback snapshot and a refusal to open a database written by a newer app. The new tables and columns (`message_files`, skills v2, `chats.skills_off`, `messages.tokens_cached`) ride on it.
- **Long chats stay small.** Transcripts load one page at a time from the main process and the renderer keeps at most 200 messages in memory; “load earlier” keeps the scroll position. Views are code-split, hot components subscribe to narrow store slices, and the highlight cache has a byte budget instead of only an entry count.
- **Docs describe what actually ships.** README, changelog, landing pages, `PLUGIN_API.md` and the in-app guide all describe 1.2.3: the MCP bridge runs the servers you enable (status, tool list, restart, logs), plugins fire `app:ready`, `chat:new` and `message:new`, and their commands are runnable from Settings and the palette.
- The story prompt builder moved into a testable module, and reply-style/skill/attachment/agent.md blocks are labelled with their priority and truncation state.
- Plugin commands can be reloaded without restarting (**Reload all plugins**) and are runnable from the palette; the guide grew an automations article and its MCP page now describes the shipped bridge instead of a placeholder.

### Fixed
- Adding a skill used to save it **enabled** — a new skill could change every reply before the user ever read it. New skills now start disabled and must be enabled explicitly.
- Builtin skills and styles were seeded only when the table was empty, so new builtins never appeared for existing users; seeding is now idempotent by stable id.
- Toast timers were never cleared on dismiss, the per-chat scroll map kept ids for deleted chats, highlight results could hold tens of megabytes, and last-read/write-stat records outlived the chats and projects they referenced.
- Per-chat attachments were only alive in the composer; there was no way to re-read a file after sending it.

### Tests
- New suites: migrations (fresh, legacy, interrupted, newer-than-app, backup-once, agent.md v1→v2 and custom-text preservation), model capability inference and cache profiles, chat files (limits, lazy read, cascade delete), prompt building (order, gating, truncation, agent.md labelling), guide parsing/parity/search/tokens, a paging + performance suite on a real 5,000-message database (page size, walk-back integrity, write/persist budgets) and bundle-size budgets on the built assets.
- Added suites for the MCP bridge (handshake, tool listing, call timeout, response cap, restart/quit lifecycle against a mock stdio server) and for prompt-library bundles (shape tolerance, required fields, category normalisation, de-duplication inside a file and against the library, size cap).
- Not covered yet: the automation guards and per-run log live in the renderer store, so they are exercised only by the UI smoke render; there is no headless suite for them.

## [1.2.1] — 2026-10-25

A small user-experience patch on top of 1.2.0: one crash fixed, and the Story Bible now stays in sync with the agent.

### Fixed
- **Story Bible no longer blanks the window.** Opening an entry whose `tags` or `links` had been stored as a plain string crashed the whole view with `TypeError: e.map is not a function`. Tool arguments are not validated, so a model replying `"tags": "fantasy"` (instead of an array) could write that shape into the database. Both columns are now normalised in the main process on write **and** on read, and the renderer parses them defensively — existing databases with bad rows open safely, no migration needed.
- Reloading the window no longer throws away your place. The app remembers the current route, chat and project, restores them on boot, and silently discards ids whose row was deleted.
- The Story Bible header, category tabs and empty-state cards printed the raw icon name (`globe World`, `person Character`, …) instead of drawing the icon. They now render the SVG icons.

### Changed
- **The Story Bible refreshes itself after the agent writes.** Creating or editing a profile through chat tools updates the view in the background (debounced, no toast, no navigation) instead of requiring an app reload.
- **Projects have their own icon.** The “new project” and “new folder” buttons in the sidebar were both a folder-with-plus; projects now use a layered stack and project rows use it too, so the two are distinguishable at a glance.

### Tests
- Added regression coverage for legacy/corrupted story `tags`/`links` rows (write normalisation, read normalisation and a simulated old database) plus the renderer-side array guard.

## [1.2.0] — 2026-10-24

The “smoother studio” release: a guided story agent, reference files in the Story Bible, and a lighter, more careful core.

### Added
- **Plot Smith — the story agent.** A four-step, option-driven wizard: brief (genre, tone, POV, length, format, audience, story language, must-haves) → **three premise options** → cast & world (4–6 characters, locations, lore, all individually includable) → three-act outline with concrete beats and a chapter plan. Plans are saved locally and can be reopened; **Create project** builds the project, bible entries, chapters and flow beats from the plan. Each step explains what it does and every generation can be cancelled. New route, sidebar entry and command-palette action.
- **Reference files in the Story Bible.** Attach `.md`, `.txt`, `.json` or `.csv` files to any entry with the file picker or by dropping them on the editor. Files are stored with the entry (2 MB each, binary files refused), listed as chips with a read-only preview, searchable by name and content, and readable by the agent through the new `read_story_file` tool (safely truncated for very large files). No more copy-pasting notes into entries.
- **Bulk import into the Story Bible.** Turn Markdown/JSON/CSV/TXT files into entries in one pass, with a preview, category inference from filenames/headings/columns, duplicate-title skipping and a hard cap. One IPC call handles the whole batch.
- **Settings → Data → storage card.** Shows the database size on disk and row counts, and adds a safe **Compact database** action (VACUUM + orphan cleanup).
- Story-agent attachment awareness: `read_story_bible`, `search_story` and `read_project` now list attached file names, `search_story` matches text inside attachments, and `read_story_file` returns the file body.
- New test groups: Story Bible import parser (25 checks), Plot Smith engine (31 checks), story vault/data-layer tests including bulk creation and compaction, and a headless server-render smoke test for the app shell and every main view.

### Changed
- **Database writes are cheaper and safer.** Persistence now runs only when a write actually happened (read-only work no longer rewrites the file), writes through a temp file + atomic rename, and avoids an extra full-size Buffer copy on each save. Added indexes for messages, story entries, chapters, flow beats, versions and attachments.
- **Bulk operations are one round-trip.** Importing entries and creating a Plot Smith project no longer fire one IPC call per row; each is a single validated operation with one persistence pass.
- **Long chats mount less.** Only the visible window of messages is mounted (older turns collapse into one spacer) and message bubbles are memoized, so a streaming reply no longer reconciles the whole transcript. Chat and app shells use narrow store subscriptions; the toast strip is isolated; the composer attaches its prompt-library shortcut once instead of on every keystroke.
- Model-health history is capped at 60 models with 40 events each, both in memory and localStorage (previously every model ever probed stayed forever).
- `search_story` now returns `{ entries, files }` so attachment hits are visible to the model.
- Story Bible import and attachment limits are enforced in the main process, not just the UI.
- Version 1.2.0 across the app, README, changelog and landing pages.

### Fixed
- Copy-button timers now clear on unmount, and the health-history cache can no longer grow without bound.
- Story-bible attachments are deleted with their entry or project (no orphaned rows or blobs), and are included in “reset all”.
- `read_story_file` prefers files from the active project, so two projects with the same filename cannot resolve to the wrong canon.
- Attaching an unreadable/empty/binary file reports a clear error instead of silently creating an empty entry.
- Server-render/test environments without a DOM no longer crash inside the Markdown sanitizer.

## [1.1.1] — 2026-10-01

### Fixed
- **App could exit instantly while validating an API key** against a misbehaving relay or local endpoint. Windows Event Log showed V8 fast-fail crashes (`0xc0000409`) with the same fault offset since v1.0.2. The main-process HTTP layer now caps buffered response bodies at 8 MB (a hostile/buggy endpoint streaming gigabytes used to exhaust the heap), `fetchModels` caps the rendered model list at 400 entries (some relays return absurd lists that froze the renderer), `updateProvider` tolerates partial payloads instead of throwing on undefined bindings, and the main process installs `uncaughtException`/`render-process-gone` guards so a future internal error shows a message instead of killing the app silently.

## [1.1.0] — 2026-09-30

### Added
- **Reply styles (Claude-style)** — six builtin personas (Default, Concise, Explanatory, Editorial, Empathetic, Formal) seeded into a new `prompt_styles` table and injected under “# Reply style”. Pick one from the composer's sparkle button; edit builtins or add custom styles in Settings → Styles. Builtins can be edited in place but never deleted; `resetAll` re-seeds them.
- **Attachments as chips** — files attached via the ADD panel now land as removable chips above the composer instead of being pasted into the input as inline text. At send time they ride in the system prompt as fenced blocks.
- **Drag & drop onto the chat** — drop OS files onto the message area, or drag a story-bible entry or chapter straight from the Story/Chapters views (custom `application/x-openplot-*` payload types); the drop target highlights.
- **Token accounting** — `tokens_in`/`tokens_out` captured from provider usage when reported (OpenAI `usage`, Anthropic `message_start`/`message_delta`), estimated from the payload otherwise, stored per assistant message, shown as a compact chip on the bubble, and summarized per model and per chat in the new Settings → Usage section.
- **Agent tools extended** — `read_story_bible` (whole bible in one call), `append_to_chapter` (safe end/beginning append), `list_projects` and `read_project`. The advertised tool list in the system prompt now matches the real registry.
- **Default skills seeded** — Continuity Guardian, Prose Polisher, Dialogue Coach and Pacing Analyst ship in Settings → Skills on first run; editable and deletable like user skills.
- **Pinned chats** — pin important conversations so they float to the top of the sidebar (persisted in the DB, works inside folders and search results).
- **Zen mode for chat** — the header and composer dim to 35% while reading or writing; focus or hover brings them back, `Esc` exits. The sidebar can slide away too (`Esc` restores).
- EPUB export now takes the author name from Settings → Chat Behavior and validates the language tag (`en`/`id`) instead of hard-coding `dc:language=en`.
- `OPENPLOT_DATA_DIR` env var redirects the whole profile (DB + settings) for clean-room test runs and screenshots.
- New icons: `expand`, `panelLeft`. Full EN + ID translations for every new string.

### Fixed
- Deep search (search inside message content) leaked LIKE wildcards in the per-chat match-count subquery — searches containing `%` or `_` returned wrong match counts.
- Deleting a message while a reply is generating is now refused (in the main process, not just the UI) so an in-flight reply can never be stranded out of order.
- `updateMessage` used COALESCE semantics that made clearing `content`/`thinking` impossible; it is now tri-state (undefined = keep, null = clear).
- Chat rows found via deep search but not by title had no rename/delete affordances and no unread badge in the sidebar.
- Scroll-position memory for deleted chats is now freed instead of accumulating.
- Plugin sandbox documented honestly: `new Function` execution is a convenience boundary, not a security boundary — plugins run with full Node access and must be trusted.
- Style button active state used accent-on-accent text that failed the 3:1 contrast minimum on the Nord theme (accent dot + normal text now, matching the thinking toggle).

### Changed
- Settings navigation gained Styles and Usage sections (12 total).

## [1.0.2] — 2026-09-29

### Added
- Universal macOS binaries: the disk image and the main macOS zip now contain both Intel and Apple silicon builds in a single download. A smaller arm64-only zip remains available.

### Changed
- The README downloads table reflects the real v1.0.2 asset names.
- Launch-promotion content (X, LinkedIn, YouTube Community, Reddit, hook A/B variations) now lives in the repository under `promo/`.

## [1.0.1] — 2026-09-29

### Fixed
- Keyboard focus reliability. Confirmations previously used `window.confirm()`, which steals keyboard focus and never returns it — the reported symptom was that typing stopped working "everywhere, sometimes". All 17 call sites now use an in-app confirm dialog with Enter/Escape/backdrop handling and localized buttons.
- Focus rescue when closing the command palette, modals and popovers, so focus never ends up on `document.body`.
- The root container now accepts focus (`tabIndex=-1`) as a recovery target, and reorder buttons stay visible while focused.

### Added
- The macOS Intel disk image promised in v1.0.0.

## [1.0.0] — 2026-09-28

Initial public release. A local-first AI chat and story-writing studio for Windows, macOS and Linux.

### Added
- Chat with any provider: OpenAI, Anthropic, OpenRouter, Groq, Ollama, LM Studio, or any OpenAI-compatible `/v1` endpoint. Streaming responses, reasoning display, agent tools, prompt library, @-mentions, per-chat overrides and a context guard.
- Story bible: worlds, locations, characters, items and lore with tags, links, search and category counts.
- Chapters: draft/revising/done statuses, reordering, focus mode, scene boards, and version history (snapshots on save, before AI edits and before restores; last 30 kept per chapter).
- One-click AI actions on the open chapter: continue writing, critique, beat outline.
- Story flow: a three-act outline board linked to chapters.
- Statistics: daily goal, streaks, a 90-day heatmap, and per-project stakes with AI arc analysis.
- Export: whole-project Markdown, plain-text manuscript and EPUB (assembled in the main process with no external dependencies), plus per-chat Markdown export.
- Organization: projects binding chats, bible, chapters and stats; collapsible chat folders; full-text chat search; command palette.
- Extensibility: `agent.md` instructions, skill packs, sandboxed JavaScript plugins, when/then automations and an MCP server registry.
- Privacy: local SQLite storage, OS credential vault for API keys (DPAPI/Keychain/libsecret), no account, no cloud, no telemetry, deletable memories.
- Interface: ten themes, ten accent colors, English and Bahasa Indonesia.
- Distribution: Windows NSIS/zip, macOS dmg/zip, Linux AppImage/tar.gz via tagged GitHub Actions builds.

### Changed
- Slimmed the highlight.js bundle from the full 386-language barrel to core plus 13 languages (renderer bundle roughly 1386 kB to ~500 kB).
- Markdown rendering during streaming is throttled to animation frames.
- Database persistence debounced to 1200 ms; DevTools no longer open automatically in development (opt-in with `OPENPLOT_DEVTOOLS=1`).

[1.3.7]: https://github.com/Mahakam-Moonlight-Studio/Kertomus/compare/v1.3.6...v1.3.7
[1.3.6]: https://github.com/Mahakam-Moonlight-Studio/Kertomus/compare/v1.3.5...v1.3.6
[1.3.5]: https://github.com/Mahakam-Moonlight-Studio/Kertomus/compare/v1.3.1...v1.3.5
[1.3.1]: https://github.com/Mahakam-Moonlight-Studio/Kertomus/compare/v1.3.0...v1.3.1
[1.3.0]: https://github.com/Mahakam-Moonlight-Studio/Kertomus/compare/v1.2.5...v1.3.0
[1.2.5]: https://github.com/Mahakam-Moonlight-Studio/Kertomus/compare/v1.2.3...v1.2.5
[1.2.3]: https://github.com/Mahakam-Moonlight-Studio/Kertomus/compare/v1.2.1...v1.2.3
[1.2.1]: https://github.com/Mahakam-Moonlight-Studio/Kertomus/compare/v1.2.0...v1.2.1
[1.2.0]: https://github.com/Mahakam-Moonlight-Studio/Kertomus/compare/v1.1.1...v1.2.0
[1.1.1]: https://github.com/Mahakam-Moonlight-Studio/Kertomus/compare/v1.1.0...v1.1.1
[1.0.2]: https://github.com/Mahakam-Moonlight-Studio/Kertomus/compare/v1.0.1...v1.0.2
[1.0.1]: https://github.com/Mahakam-Moonlight-Studio/Kertomus/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/Mahakam-Moonlight-Studio/Kertomus/releases/tag/v1.0.0
