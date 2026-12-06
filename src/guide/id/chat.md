---
title: Dasar chat
summary: Mengirim, berhenti, mengulang, dan override per chat.
order: 2
---

# Dasar chat

## Mengirim
- `Enter` mengirim; `Shift+Enter` baris baru.
- Composer tumbuh sampai sekitar delapan baris, lalu menggulir.
- `Esc` menutup popover model atau skill.

## Berhenti dan mengulang
Saat balasan mengalir tombol kirim berubah menjadi **Stop**. Berhenti menyimpan teks yang sudah ada — itu pesan sungguhan, bukan buangan.

**Regenerate** menjalankan ulang giliran asisten terakhir. Balasan sebelumnya tetap ada di menu pesan agar kamu bisa membandingkan.

## Override per chat
Header menampilkan model, meter token, dan chip proyek. Setiap chat menyimpan:
- model dan override temperature,
- system prompt (menggantikan yang global hanya untuk chat ini),
- pengaturan thinking dan anggarannya,
- goal sesi — instruksi tersemat yang masuk ke setiap prompt,
- pengecualian skill per chat.

## Pemanggilan alat
Chat dan Agent masing-masing mulai dengan tool calling **mati** dan punya tombol sendiri. Di **Pengaturan → Perilaku Chat** kamu memilih kategori bawaan untuk sesi baru — catatan perencanaan, Kitab Cerita, bab, proyek, memori, mode dan skill, Web, serta MCP — dan menu **Alat** setiap chat bisa menimpa daftar itu atau kembali ke bawaan meja. Menu menampilkan berapa kategori yang aktif dan mana saja; Pengaturan punya tombol Reset default untuk tiap meja. Hanya kategori yang aktif yang dikirim ke model, dan proses utama menolak panggilan dari kategori yang mati. **Riset web** sendiri adalah sebuah kategori, jadi menyalakannya juga mengaktifkan tool calling meja itu.

## Mode
Mode bersifat opsional dan mulai **mati**. Buka menu mode di composer untuk memilih Rencana atau Ide di Chat, atau Rencana, Ide, Tulis atau Edit di Agent. Balasan yang ditulis dalam mode mendapat pemisah berwarna di transkrip; balasan biasa tidak. Di Chat, kamu yang memilih. Agent bisa menyalakan dan berpindah mode sendiri saat pekerjaan berubah. Riset web dan panggilan tool muncul di dock **Aktivitas** di bawah jawaban, bukan di atasnya.

## Merapikan
- **Folder** mengelompokkan chat di sidebar, terpisah untuk Chat dan Agent. Klik folder untuk membukanya dan pakai `+` di sana untuk mulai chat di dalamnya; tarik chat mana pun ke folder untuk memasukkannya, dan ke judul **Chat** untuk mengeluarkannya lagi.
- **Pin** menahan chat di atas.
- **Ganti nama** dari baris chat atau header.
- **Pindah cepat** — `Ctrl+P` membuka palette khusus chat dan proyek; ketik sebagian judul, nama proyek, atau workspace lalu tekan `Enter`.
- Menghapus chat menghapus pesan dan file terlampirnya. Tidak ada undo — ekspor dulu lewat [[settings:data]] bila chat itu penting.

## Apa yang benar-benar dilihat model
Buka [[settings:agentmd]] dan tekan **Pratinjau prompt** untuk melihat system prompt persis untuk pesan berikutnya: sistem, agent.md, proyek, memori, skill, goal, gaya, tools, lampiran.
