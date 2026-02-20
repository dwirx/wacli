# wacli

`wacli` adalah WhatsApp CLI berbasis Bun + Baileys dengan penyimpanan lokal SQLite untuk sinkronisasi dan pencarian pesan cepat.

## Fitur Saat Ini (v1 Foundation + Phase 2 awal)

- Auth interaktif via QR: `auth`
- Sync non-interaktif: `sync`
- List dan search pesan lokal: `messages list`, `messages search`
- Detail/context/export pesan: `messages show`, `messages context`, `messages export`
- Kirim pesan teks: `send text`
- Contacts lokal: `contacts search/show`, alias dan tags lokal
- Contacts lokal: `contacts list/search/show`, alias dan tags lokal
- Chats/groups lokal: `chats list/show`, `groups list/info`
- Store lock single-instance (`LOCK`) untuk mencegah konflik sesi
- Output human-readable default, `--json` untuk scripting

## Prasyarat

- Bun terbaru
- Node.js terbaru (dipakai sebagai bridge koneksi Baileys agar stabil)

## Instalasi

1. Install dependency project:

```bash
bun install
```

2. Pastikan dependency WhatsApp terpasang:

```bash
bun add @whiskeysockets/baileys qrcode-terminal
```

## Menjalankan CLI

Jalankan dari source:

```bash
bun run src/index.ts help
```

Atau gunakan flag global:

```bash
bun run src/index.ts --help
```

Mode development:

```bash
bun run dev -- help
```

## Build

Build ke `dist/wacli.js`:

```bash
bun run build
```

Jalankan hasil build:

```bash
bun dist/wacli.js help
```

## Alur Penggunaan Disarankan

### 1. Login (sekali)

```bash
bun run src/index.ts auth
```

- Akan tampil QR di terminal.
- Scan dari WhatsApp HP: `Linked Devices` -> `Link a device`.

### 2. Cek status auth

```bash
bun run src/index.ts auth status
```

Kalau sukses, output akan menunjukkan `auth status: authenticated`.

### 3. Sync pesan ke lokal

Sync sekali:

```bash
bun run src/index.ts sync --once
```

Sync terus menerus (long-running):

```bash
bun run src/index.ts sync --follow
```

### 4. Lihat pesan lokal

```bash
bun run src/index.ts messages list --limit 20
```

### 5. Cari pesan lokal

```bash
bun run src/index.ts messages search "invoice" --limit 20
```

Dengan filter chat tertentu:

```bash
bun run src/index.ts messages search "invoice" --chat 628123456789@s.whatsapp.net --limit 20
```

### 5b. Lihat detail/context pesan

```bash
bun run src/index.ts messages show --chat 628123456789@s.whatsapp.net --id ABCDEF
bun run src/index.ts messages context --chat 628123456789@s.whatsapp.net --id ABCDEF --before 3 --after 3
```

### 5c. Export pesan

```bash
bun run src/index.ts messages export --format json --output /tmp/messages.json --query invoice --limit 100
bun run src/index.ts messages export --format csv --output /tmp/messages.csv --chat 628123456789@s.whatsapp.net --limit 200
```

### 6. Kirim pesan teks

```bash
bun run src/index.ts send text --to 628123456789 --message "Halo dari wacli"
```

### 7. Kelola kontak/chats/groups lokal

```bash
bun run src/index.ts contacts list --limit 50
bun run src/index.ts contacts search "budi" --limit 20
bun run src/index.ts contacts show --jid 628123456789@s.whatsapp.net
bun run src/index.ts contacts alias set --jid 628123456789@s.whatsapp.net --alias "Budi Kerja"
bun run src/index.ts contacts tags add --jid 628123456789@s.whatsapp.net --tag vip
bun run src/index.ts chats list --limit 20
bun run src/index.ts groups list --limit 20
```

Catatan kualitas nama kontak:

- Nama kontak didapat dari event `contacts.upsert`, `chats.upsert/update`, dan metadata pesan saat sync.
- Mendukung Baileys v7 LID: jika ada pasangan LID<->PN, data kontak akan ditautkan otomatis.
- Jalankan `sync --follow` beberapa menit setelah auth pertama agar metadata nama lebih lengkap.
- Nama tampilan yang dipakai `contacts` adalah prioritas: alias lokal -> full name -> push name -> business name.
- Jika data nama belum tersedia dari WA, CLI fallback ke nomor/JID supaya tetap mudah dikenali.

## Global Flags

- `--store DIR`: override store directory (default `~/.wacli`)
- `--json`: output JSON untuk scripting

Contoh:

```bash
bun run src/index.ts --store /tmp/wacli-dev auth status
bun run src/index.ts --json messages list --limit 5
```

## Daftar Command

```text
wacli [--store DIR] [--json] <command>

help

auth [--follow] [--idle-exit 30s]
auth status
auth logout

sync [--once] [--follow] [--download-media]

messages list [--chat JID] [--from JID] [--limit N] [--before TS] [--after TS] [--type text|image|video|audio|document]
messages search <query> [--chat JID] [--from JID] [--limit N] [--before TS] [--after TS] [--type text|image|video|audio|document]
messages show --chat JID --id MSG_ID
messages context --chat JID --id MSG_ID [--before N] [--after N]
messages export --format json|csv --output PATH [--query Q] [--chat JID] [--from JID] [--limit N] [--before TS] [--after TS] [--type text|image|video|audio|document]

contacts search <query> [--limit N]
contacts list [--limit N]
contacts show --jid JID
contacts alias set --jid JID --alias "Name"
contacts alias rm --jid JID
contacts tags add --jid JID --tag TAG
contacts tags rm --jid JID --tag TAG

chats list [--query TEXT] [--limit N]
chats show --jid JID

groups list [--query TEXT] [--limit N]
groups info --jid GROUP_JID

send text --to PHONE_OR_JID --message TEXT

doctor [--connect]
```

## Struktur Store

Default store: `~/.wacli`

Isinya:

- `auth_info/`: state auth Baileys
- `wacli.db`: SQLite utama
- `media/`: placeholder media
- `LOCK`: lock file single instance

## Verifikasi & Quality

```bash
bun test
bun run check:fast
bun run check
```

## Troubleshooting

### 1. `Store is already locked`

Artinya ada proses lain yang masih jalan atau lock stale.

- Cek proses yang aktif.
- `wacli` sekarang otomatis membersihkan stale lock (PID sudah mati) pada saat acquire lock.

### 2. `auth status: not authenticated` padahal baru auth

Jalankan auth ulang sampai selesai tanpa interrupt:

```bash
bun run src/index.ts auth
bun run src/index.ts auth status
```

### 3. `sync --once` sukses tapi `(no data)`

Jalankan lagi `sync --once` dan tunggu sampai selesai, lalu cek list lagi:

```bash
bun run src/index.ts sync --once
bun run src/index.ts messages list --limit 20
```

Jika pesan ada tapi nama kontak belum tampil lengkap:

```bash
bun run src/index.ts sync --follow
# biarkan jalan 2-5 menit lalu Ctrl+C
bun run src/index.ts contacts list --limit 100
```

### 4. Error `401 conflict device_removed`

- Buka WhatsApp di HP -> `Linked Devices`
- Hapus device web/CLI yang bentrok
- Jalankan ulang auth

Jika perlu reset state lokal:

```bash
bun run src/index.ts auth logout
bun run src/index.ts auth
```

### 5. Log Baileys sangat ramai

Pada versi ini, bridge auth/sync sudah dibuat `silent` untuk menekan noise log. Jika masih ada log, itu biasanya warning runtime non-fatal.
