# Media Centralization Plan

## Current Source Roots

### Music

- `/Volumes/X10 Pro/Music/HDtracks`
- `/Volumes/X10 Pro/Music/Hi-Res Tracks`
- `/Volumes/X10 Pro/Music/Music from iMac`
- `/Volumes/Seagat BarracudaSSD/Music/HDtracks`
- `/Volumes/Seagat BarracudaSSD/Music/Music`
- `/Volumes/Seagat BarracudaSSD/Music/Music from iMac`
- `/Users/rdacus/Music`

### Video

- `/Volumes/Seagat BarracudaSSD/Video`
- `/Users/rdacus/Movies`

## What The Audits Show

- The X10 and Barracuda drives both contain music collections, but the folder naming is not fully normalized.
- On X10, the hi-res collection currently lives under `Hi-Res Tracks`.
- On Barracuda, the equivalent hi-res material currently lives under `Music/Music`.
- The Apple Music-style trees contain library metadata, caches, and support artifacts that should not be directly managed by the daemon.
- The hi-res trees also contain editing artifacts such as `.aup`, `*_data`, and AppleDouble `._*` files that should be excluded from managed output.
- The Barracuda video tree already contains Plex-oriented derived files like `Plex Versions` and disc-structure artifacts like `BDMV`.

## Target Architecture

### Music

```text
/Volumes/X10 Pro/Music/
├── Roon AI Engine/
│   ├── Inbox/
│   ├── Library/
│   ├── Quarantine/
│   ├── Duplicates/
│   └── .musicdb/
└── existing source/archive roots...
```

### Video

```text
/Volumes/Seagat BarracudaSSD/Video AI Engine/
├── Inbox/
├── Library/
├── Quarantine/
├── Duplicates/
├── Transcodes/
└── .mediadb/
```

## Operating Model

1. Treat all current roots as read-only source material during audit and migration.
2. Build clean managed libraries separately from the current Apple Music and Plex-adjacent trees.
3. Ingest new media only through managed `Inbox` folders.
4. Let Roon and Plex watch only the managed output libraries once migration quality is acceptable.

## Next Build Steps

1. Add identification and metadata enrichment for music.
2. Add source-library scanners that can stage approved music from the existing roots.
3. Add video inventory logic for codec, container, resolution, audio streams, subtitles, and artwork/metadata validation.
4. Add recurring audit jobs so the system can detect drift, new duplicates, and metadata improvements over time.
