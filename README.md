# wacli

CLI WhatsApp berbasis Bun + Baileys dengan local sync ke SQLite untuk pencarian cepat.

## Status

`wacli` saat ini masih tahap fondasi v1:

- Auth interaktif via QR (`wacli auth`)
- Sync non-interaktif (`wacli sync`)
- Message list/search dari database lokal (`wacli messages list|search`)
- Send text (`wacli send text`)
- Store locking single-instance

## Prasyarat

- Bun terbaru
- Node-compatible environment (Linux/macOS)

Dependensi runtime WhatsApp dipasang manual:

```bash
bun add @whiskeysockets/baileys qrcode-terminal
```

## Instalasi

```bash
bun install
```

## Menjalankan CLI

Jalankan langsung dari source:

```bash
bun run src/index.ts --help
```

Atau via script:

```bash
bun run start -- --help
```

Mode development (hot reload):

```bash
bun run dev -- --help
```

## Build

Build output ke `dist/wacli.js`:

```bash
bun run build
```

Menjalankan hasil build:

```bash
bun dist/wacli.js --help
```

## Alur Pakai Dasar

1. Login sekali:

```bash
bun run src/index.ts auth
```

Perintah `auth` akan menampilkan QR di terminal. Jika renderer QR tidak tersedia, CLI akan menampilkan QR raw sebagai fallback.

2. Cek status session:

```bash
bun run src/index.ts auth status
```

3. Sync message:

```bash
bun run src/index.ts sync --once
```

4. Cari pesan lokal:

```bash
bun run src/index.ts messages search "invoice" --limit 20
```

5. Kirim pesan text:

```bash
bun run src/index.ts send text --to 628123456789 --message "Halo dari wacli"
```

## Store Directory

Default store: `~/.wacli`.

Override dengan `--store`:

```bash
bun run src/index.ts --store /tmp/wacli-dev auth status
```

Isi store:

- `auth_info/` state auth Baileys
- `wacli.db` database SQLite
- `media/` cadangan media
- `LOCK` file lock proses aktif

## Command Ringkas

```text
wacli [--store DIR] [--json] <command>

auth [--follow] [--idle-exit 30s]
auth status
auth logout

sync [--once] [--follow] [--download-media]

messages list [--chat JID] [--limit N] [--before TS] [--after TS]
messages search <query> [--chat JID] [--from JID] [--limit N]

send text --to PHONE_OR_JID --message TEXT

doctor [--connect]
```

## Quality Commands

```bash
bun run check:fast
bun run check
bun test
```

## Catatan Operasional

- `sync` dan `send` tidak boleh memunculkan QR. Kalau session belum ada, jalankan `auth` dulu.
- Jalankan satu instance saja per store untuk menghindari konflik session perangkat.
- Untuk scripting, gunakan `--json`.

## Troubleshooting Auth

- Error `401 conflict device_removed`:
  - Buka WhatsApp di HP, masuk ke **Linked Devices**, hapus perangkat web/CLI yang bentrok.
  - Jalankan ulang: `bun run src/index.ts auth`
  - Jika masih gagal, reset local auth dulu: `bun run src/index.ts auth logout`, lalu `auth` lagi.
