# Roon AI Music Engine

Step 1 and Step 2 scaffold for a background daemon that:

- validates the external music-drive layout
- initializes SQLite state and file-backed logging
- watches the `Inbox/` folder for supported audio files
- waits for files to finish copying
- registers them into a serialized processing queue

The recommended production layout is to keep the AI-managed engine separate from the existing Apple Music-style library tree. For the X10 SSD in this workspace, the intended managed root is:

`/Volumes/X10 Pro/Music/Roon AI Engine`

## Expected drive layout

```text
<MUSIC_DRIVE_ROOT>/
├── Library/
├── Inbox/
├── Quarantine/
├── Duplicates/
└── .musicdb/
```

## Setup

1. Copy `.env.example` to `.env`.
2. Set `MUSIC_DRIVE_ROOT` to the AI-managed root on the external SSD.
3. Optionally set `SOURCE_LIBRARY_ROOTS` to the existing read-only source collections you want to analyze later.
4. Run `pnpm audit:library` with `AUDIT_ROOT` set if you want a read-only inventory of the current collection.
5. Install dependencies with `pnpm install`.
6. Start the daemon with `pnpm dev`.

## Current scope

This scaffold intentionally stops after intake queueing. Identification, enrichment, quality scoring, tagging, and final move logic will plug into the queued job flow in the next phases.

## Recommended Operating Model

- Treat the existing `HDtracks`, `Music`, and `Music from iMac` trees as source/archive content.
- Drop only new inbound files into `Roon AI Engine/Inbox`.
- Point Roon at `Roon AI Engine/Library` once the pipeline is writing clean, managed output.
- Leave Apple Music and iTunes support files untouched.
