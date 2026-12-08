---
title: agent.md
summary: Aturan yang mengalahkan gaya, skill, dan memori.
order: 7
---

# agent.md

agent.md adalah file instruksi permanenmu. Ada dua jalur: **API AI** untuk provider cloud dan **Local AI** untuk model yang berjalan di mesin ini atau LAN-mu. Jalurnya mengikuti Base URL provider yang dipilih, dan provider juga bisa ditandai **Server model lokal** di Pengaturan → AI Providers, jadi Ollama remote di balik tunnel atau domain tetap memakai file lokal yang lebih ringkas, bukan file cloud.

## Isi yang cocok
- Aturan suara dan craft yang berlaku untuk semua tulisanmu.
- Etiket tools: baca sebelum menulis, tanya sebelum edit destruktif.
- Hal yang tidak boleh dilakukan model.

Yang **tidak** cocok: fakta cerita (story bible), alur kerja yang bisa dipakai ulang (skill), instruksi sekali pakai (pesan itu sendiri).

## Prioritas
1. System prompt dan aturan keamanan provider.
2. agent.md.
3. Konteks proyek.
4. Skill.
5. Gaya balasan.
6. Memori.
7. Pesanmu.

Saat dua aturan bertabrakan, yang lebih tinggi menang; model diminta menyebutnya dalam satu baris alih-alih memilih diam-diam.

## Mengedit
[[settings:agentmd]]: pilih **API AI** atau **Local AI**, edit, lalu **Pratinjau prompt** untuk melihat hasil gabungan. **Pulihkan bawaan** memuat teks bawaan jalur itu, templat API memberi titik awal novelis, editor, atau minimal, dan penghitung menunjukkan karakter serta perkiraan token. Jalur lokal sengaja dibuat pendek — setiap kata adalah token prompt di perangkatmu sendiri — dan membiarkannya kosong berarti agent.md tidak dikirim ke provider lokal.

Untuk server yang bukan di localhost atau LAN-mu (tunnel, domain di depan komputer rumah, Ollama remote), buka Pengaturan → AI Providers, centang **Server model lokal** pada provider itu, lalu simpan. Tanda ini bertahan setelah restart dan juga membuat Thinking mati mengirim `reasoning_effort` ke endpoint tersebut.

Kedua jalur menyimpan drafnya sendiri saat kamu berpindah tab atau bagian; **Buang** menghapus draf yang sedang terbuka.

## Upgrade
Bawaan API saat ini adalah **v3**: bukti dulu, konteks ringkas, tools canon, kebijakan memori, sitasi riset, dan kontrak rating. Saat versi baru membawa bawaan yang lebih baik, agent.md API diganti **hanya jika masih persis sama dengan teks bawaan lama** (v1 atau v2). Ubah satu karakter saja, tidak ada yang disentuh — toast sekali memberi tahu bahwa bawaannya berubah. Bawaan lokal diisi sekali; setelah itu milikmu.
