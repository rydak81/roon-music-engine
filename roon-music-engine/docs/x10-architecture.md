# X10 Library Architecture

## Goal

Build an AI-managed Roon library on the X10 SSD without mutating the existing Apple Music and legacy archive structure in place.

## Recommended Layout

```text
/Volumes/X10 Pro/Music/
├── HDtracks/                     # Existing source/archive
├── Music/                        # Existing mixed source tree
├── Music from iMac/              # Existing Apple/iTunes source tree
└── Roon AI Engine/               # New managed daemon root
    ├── Inbox/
    ├── Library/
    ├── Quarantine/
    ├── Duplicates/
    └── .musicdb/
```

## Why This Is Safer

- The current `Music` root is already an Apple Music library root with `RDMusicLibrary.xml`.
- Existing content includes AppleDouble `._*` sidecars, iTunes support folders, and audio-editing project artifacts such as `.aup` and `*_data`.
- Letting the daemon rename or move files inside that mixed tree would make it harder to preserve Apple Music compatibility and future cleanup.

## Operating Rules

- Existing trees are read-only source material for audit and migration.
- The daemon only watches `Roon AI Engine/Inbox`.
- The daemon only writes into `Roon AI Engine/Library`, `Quarantine`, `Duplicates`, and `.musicdb`.
- Roon should eventually watch only the managed `Library` output.

## Migration Strategy

1. Run read-only audits on the existing source trees.
2. Identify clean albums/tracks and duplicate candidates.
3. Copy approved content into the AI-managed intake flow instead of moving source files directly.
4. After confidence is high, let new acquisitions land in `Inbox` first and keep the legacy trees as archival reference.
