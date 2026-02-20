# wacli

`wacli` adalah WhatsApp CLI berbasis Bun + Baileys dengan penyimpanan lokal SQLite untuk sinkronisasi dan pencarian pesan cepat.

## Fitur Saat Ini (v1 Foundation)

- Auth interaktif via QR: `auth`
- Sync non-interaktif: `sync`
- List dan search pesan lokal: `messages list`, `messages search`
- Kirim pesan teks: `send text`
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

Catatan: command `--help` global belum aktif. Gunakan `help`.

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

### 6. Kirim pesan teks

```bash
bun run src/index.ts send text --to 628123456789 --message "Halo dari wacli"
```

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
- Jika proses sudah mati tapi lock masih ada, hapus `~/.wacli/LOCK` lalu jalankan lagi.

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
