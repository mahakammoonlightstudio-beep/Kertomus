# Reddit & forum posts

Reddit membenci iklan. Post yang berhasil terdengar seperti orang berbagi proyek,
bukan menjual produk. Aturan singkat:

- **Ikuti aturan subreddit.** Banyak subreddit (mis. r/writing) melarang promosi
  langsung — pakai varian "feedback request" dan taruh link hanya saat ditanya
  atau di komentar.
- **Berdiam di komentar.** Jawab pertanyaan teknis dengan jujur.
- Akun yang belum pernah berkontribusi di sub akan cepat dianggap spam.

Hook yang dipakai di semua post: **AI deleted your paragraph. Kertomus gives it back.**

---

## Reddit (English) — r/SideProject style

**Judul:**

> AI deleted your paragraph. Kertomus gives it back — I built a free local-first writing studio with a recovery bin for AI-edited prose

**Isi post:**

> I once lost a paragraph I liked to an AI rewrite. What was left was a worse version, no undo, and no record of the sentence I actually wanted. So I built Kertomus, a free open-source desktop studio for Windows, macOS and Linux.
>
> The feature I care about most is **Text Dump**: every AI rewrite and manual save moves the displaced prose into a recovery bin beside your chapters. Preview it, copy it, or restore it to its old slot — restore asks before overwriting newer text.
>
> Around that:
>
> - A real Story Bible: worlds, characters, locations, items and lore, tagged, searchable, linked and readable by the Agent with tools.
> - Chapters with version history, focus mode and a three-act board.
> - New in 1.3.7: an offline Revision Desk, guided revision passes in Agent, a Submission Kit and standard manuscript DOCX export.
> - Bring your own model: OpenAI, Anthropic, OpenRouter, Groq, Ollama, LM Studio, or any OpenAI-compatible endpoint.
>
> Everything is stored in a local SQLite database — no account, no cloud, no telemetry. MIT licensed.
>
> Free download: https://mahakammoonlightstudio-beep.github.io/Kertomus/
> Product Hunt: https://www.producthunt.com/products/kertomus
>
> Brutal feedback welcome, especially on the writing tools.

---

## Reddit (English) — r/LocalLLaMA style (technical)

**Judul:**

> I built a local-first AI writing studio with a Text Dump that restores prose an AI edit displaced — works with Ollama/LM Studio, MIT

**Isi post:**

> AI deleted your paragraph. Kertomus gives it back. I built Kertomus as a local-first alternative to cloud writing apps, and the feature people ask about first is Text Dump.
>
> Technical notes:
>
> - Any OpenAI-compatible `/v1` endpoint works: Ollama, LM Studio, llama.cpp server, vLLM, or hosted APIs if you want them.
> - Text Dump records displaced prose on every AI rewrite and manual save; restore uses a conflict check so it refuses to overwrite newer text unless you confirm.
> - The Agent reads the Story Bible through tools, and 1.3.7 adds an offline Revision Desk plus standard manuscript DOCX export built in the main process with the existing ZIP writer.
> - Storage is SQLite via sql.js in the OS user-data dir; API keys go through DPAPI/Keychain/libsecret when available.
> - No account, no cloud sync, no telemetry. The renderer cannot open a socket.
>
> Source: https://github.com/mahakammoonlightstudio-beep/Kertomus — free binaries (Windows/macOS/Linux): https://mahakammoonlightstudio-beep.github.io/Kertomus/
>
> Questions about the architecture welcome.

---

## Reddit (English) — r/writing style (feedback-first)

**Judul:**

> Writers who use AI for brainstorming: what would your ideal tool look like? (I built one and want feedback)

**Isi post:**

> I write fiction as a hobby and kept stitching together a chat window, a notes app, and a manuscript file. Eventually I built my own tool — but before going further, I want to hear from actual writers what's missing.
>
> The one thing I refused to ship without: a way to get back a paragraph an AI edit displaced. Kertomus calls it Text Dump — the old text sits in a recovery bin and you can restore it to its old slot. Beyond that: a Story Bible the AI can reference, chapters with version history, a three-act outline board, and stats like daily goals and streaks.
>
> If you use AI while writing: what's the thing existing tools always get wrong for you? Structure? Memory of your story? Tone? I'm collecting real complaints, not validating my own assumptions.

*(Link tidak disertakan di post ini — taruh di komentar jika aturan sub mengizinkan, atau bagikan saat ada yang bertanya.)*

---

## Reddit / forum (Bahasa Indonesia)

**Judul:**

> AI menghapus paragrafmu. Kertomus mengembalikannya — saya bikin studio menulis gratis dan open source

**Isi post:**

> AI menghapus paragrafmu. Kertomus mengembalikannya. Itu janji utama Kertomus, studio menulis desktop gratis dan open source untuk Windows, macOS, dan Linux yang saya bangun setelah kehilangan paragraf bagus karena ditulis ulang AI.
>
> Fitur yang paling saya jaga adalah **Text Dump**: setiap tulis ulang AI dan simpan manual memindahkan prosa yang tergeser ke tempat pemulihan di samping bab. Pratinjau, salin, atau pulihkan ke posisi lamanya; pemulihan bertanya dulu sebelum menimpa teks yang lebih baru.
>
> Di sekitarnya:
>
> - Story Bible: dunia, karakter, lokasi, item, lore — bertag, bisa dicari, bertautan, dan dibaca Agent lewat tools.
> - Bab dengan riwayat versi, focus mode, dan papan tiga babak.
> - Baru di 1.3.7: Revision Desk offline, pass revisi terpandu di Agent, Submission Kit, dan ekspor naskah standar DOCX.
> - Bawa model sendiri: OpenAI, Anthropic, OpenRouter, Groq, Ollama, LM Studio, atau endpoint OpenAI-compatible apa pun.
>
> Semua data di database SQLite lokal — tanpa akun, tanpa cloud, tanpa telemetri. Lisensi MIT.
>
> Unduh gratis: https://mahakammoonlightstudio-beep.github.io/Kertomus/id/
> Product Hunt: https://www.producthunt.com/products/kertomus
>
> Feedback kasar sangat ditunggu, apalagi soal alat menulisnya.
