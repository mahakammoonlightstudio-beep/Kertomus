# Konten promosi Kertomus

Folder ini berisi post siap kirim untuk X (Twitter), LinkedIn, YouTube
Community, dan Reddit/forum, dalam dua bahasa (English + Bahasa Indonesia).
Semua post memakai satu hook yang sama di kalimat pertama:

> **AI deleted your paragraph. Kertomus gives it back.**

Rilis yang dipromosikan: **v1.3.7 — Revision Desk & Submission Kit**.
Link utama:

- Landing page EN: https://mahakammoonlightstudio-beep.github.io/Kertomus/
- Landing page ID: https://mahakammoonlightstudio-beep.github.io/Kertomus/id/
- Product Hunt: https://www.producthunt.com/products/kertomus?utm_source=other&utm_medium=social
- GitHub: https://github.com/mahakammoonlightstudio-beep/Kertomus

## Isi folder

| File | Untuk platform |
|---|---|
| `x-posts.md` | Thread X (6 tweet) + single tweet cadangan, EN & ID |
| `linkedin-posts.md` | Post LinkedIn storytelling, EN & ID |
| `youtube-community-posts.md` | Post YouTube Community, EN & ID |
| `hook-variations.md` | Variasi hook A/B untuk tweet pembuka, EN & ID |
| `reddit-forum-posts.md` | Post Reddit/forum per subreddit, EN & ID |
| `comment-replies.md` | Template balasan komentar untuk pertanyaan umum, EN & ID |
| `posting-schedule.md` | Jadwal pelaksanaan 7 hari (WIB) + pelacakan metrik |
| `bio-and-store.md` | Bio GitHub, deskripsi repo, dan deskripsi store siap tempel |

## Checklist sebelum posting

- [ ] Link yang dipakai post adalah landing page — https://mahakammoonlightstudio-beep.github.io/Kertomus/ — yang otomatis mendeteksi OS dan menyerahkan installer terbaru.
- [ ] Untuk post berbahasa Indonesia, pakai link https://mahakammoonlightstudio-beep.github.io/Kertomus/id/ agar preview kartunya juga berbahasa Indonesia. Jika tagline/branding berubah: edit `docs/og-card.html` / `docs/og-card-id.html`, jalankan `node scripts/make-og-image.mjs [kartu] [output]`, commit PNG-nya.
- [ ] Jangan kirim EN dan ID untuk platform yang sama di hari yang sama — pisahkan 2–3 hari agar tidak spam audiens yang sama.
- [ ] Jangan minta upvote. Sebut Product Hunt sebagai tempat menemukan Kertomus, bukan sebagai tugas.

## Catatan gaya

- Hook **"AI deleted your paragraph. Kertomus gives it back."** selalu jadi kalimat pertama (versi ID: "AI menghapus paragrafmu. Kertomus mengembalikannya.").
- Sudut jualan utama: ceritakan Text Dump, lalu gratis + open source + local-first.
- Jangan terdengar seperti iklan: akhiri dengan ajakan feedback, bukan hard sell.
