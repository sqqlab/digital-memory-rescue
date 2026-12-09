# Digital Memory Rescue

**Live App:** https://sqqlab.github.io/digital-memory-rescue/

> **A zero-upload, browser-only recovery studio for old iPod & iTunes `.ithmb` photo caches.**
> Drop an entire `iPod Photo Cache` folder or loose `.ithmb` files, preview your recovered photos on a 2000s Mac OS X Aqua 35mm Light Table, rename them inline, and export clean JPG/PNG files or a ZIP archive - even with Wi-Fi turned off.

---

## Why This Exists

People searching for an `.ithmb` reader usually aren't file-format hobbyists. They just uncovered an old hard drive, iTunes backup, or 15-year-old iPod holding the **only surviving copies** of childhood or family photos.

Existing recovery options are surprisingly hostile:
- Abandoned 2010s desktop shareware with broken macOS/Windows compatibility or unsigned-binary warnings
- Web converters asking people to **upload private personal photos to unknown servers**
- Obscure Python/C command-line scripts out of reach for non-engineers

**Product thesis:** *This isn't a file converter - it's a zero-knowledge, zero-friction digital memory rescue studio.*

---

## Try It in 30 Seconds (No `.ithmb` File Needed)

Open the app and click **`✦ Enter Demo`**:
1. **Interactive Drop Stage:** Watch a synthetic `Sample iPod Photo Cache` folder (containing opaque `T149.ithmb`, `F1028_1.ithmb`, `mystery_ipod_2005.ithmb`, and a binary `Photo Database`) drop onto the Light Table and decode through the **exact same production binary engine** used for real files.
2. **Explore Freely (`Things to try ▾`):** Filter restored albums, rename ugly hash filenames inline, zoom in with the Lightbox (`←` / `→`), switch export formats (`Original` / `All as JPG` / `All as PNG`), or open the **Classic Photo Helper** to rescue a renamed 2005 raw `.ithmb` file.

---

## What It Supports

A format spike on a real 90-photo 2012 `iPod Photo Cache` revealed that `.ithmb` is **not a single format** - there are two distinct Apple generations in the wild, and Digital Memory Rescue decodes both automatically:

| Generation | Example Files | How Digital Memory Rescue Decodes It |
|---|---|---|
| **Modern iTunes / iOS Photo Cache** | `F00/T149.ithmb` + `Photo Database` | Detects JPEG magic bytes (`FF D8 FF`) instantly with zero re-compression; parses Apple's `Photo Database` (`mhfd` binary tree) to restore **original filenames** (including CJK/Unicode) and **album groupings**. Works even without a `Photo Database`. |
| **Classic iPod Raw Pixel Packs (2004-2009)** | `F1028_1.ithmb`, `F3004_1.ithmb`, etc. | Decodes multi-frame uncompressed raw pixel buffers (`RGB565LE`, `RGB565BE`, `UYVY`/TV-out YUV422, `RGBA8888`) via `Photo Database` offsets or Apple's `F####` filename convention. |
| **Renamed / Orphaned Classic Files** | `mystery_ipod_2005.ithmb` (no DB, no `F####`) | Opens the **Classic Photo Helper**: ranks Apple iPod models by exact file-size divisibility (`Best match`) with live `<canvas>` preview and collapsed symptom-driven fine-tuning (width, height, color style, start shift). |

---

## Key UX & Product Highlights

- **Private by design (verifiable offline):** Strictly 100% client-side in browser RAM. Zero backend, zero analytics, zero font CDNs, zero external network requests (`0` post-load requests verified on the production bundle).
- **Real-archive ergonomics (validated on a 90-photo real backup):**
  - Pinned top Mac OS X Aqua toolbar (`+ Open… ▾`, `Format:`, `Export Roll`) and pinned album sidebar stay reachable without scrolling past dozens of film strips.
  - Per-frame multi-select checkboxes, single-photo save, in-RAM JPG/PNG Canvas conversion, and native OS Save As dialog (`showSaveFilePicker` with graceful browser-download fallback on Safari/Firefox).
  - **Flat-by-default ZIP export** (zero duplicate files) with an opt-in **By album** toggle and inline `i` tooltip explaining iPod's playlist-style album semantics.
  - **Smart Guardrail:** Keeps all photo data strictly in RAM (zero disk trace on shared computers) while showing a Mac OS X confirmation sheet if you try to replace or clear an unexported roll with unsaved renames.
- **Tactile visual identity:** 2000s Mac OS X Aqua × Aqua Clarity 35mm backlit Light Table designed to feel calm, archival, and respectful of personal memories.

---

## Product Scope & QA

- **Product Brief (Problem, Scope, Dual Audience & Non-Goals):** [product-brief.md](product-brief.md)
- **Pre-Release 4-Bucket Stress & Offline QA Checklist:** [pre-release-qa-checklist.md](pre-release-qa-checklist.md)

---

## Architecture Overview

Pure TypeScript binary decoders live in `src/core/` with zero React/DOM dependencies so every byte-level parser and edge case is fast to unit-test in Node (`Vitest`):

```text
src/
├── core/                  # Pure TypeScript, zero DOM/React dependencies (20 Vitest tests)
│   ├── formats.ts         # Classic Apple iPod format table + exact-size preset matcher
│   ├── photoDatabase.ts   # Binary parser for Apple `Photo Database` (mhfd/mhii/mhni/mhba)
│   ├── ithmbDecoder.ts    # Auto-detecting JFIF + RGB565LE/BE + UYVY + RGBA + manual decoder
│   ├── filenames.ts       # Cross-platform sanitization (CJK, Windows reserved, length cap, dedupe)
│   ├── exportPlanner.ts   # Pure flat vs. playlist-album ZIP path planner
│   └── core.test.ts       # 20 unit & edge-case stress tests
├── services/              # Browser-side File/Folder intake, Canvas transcoding, OS Save As & fflate ZIP
│   ├── archiveService.ts
│   └── demoFixtureService.ts
├── ui/                    # Mac OS X Aqua + 35mm Light Table React components
│   ├── FilmStripLightTable.tsx
│   ├── LightboxModal.tsx
│   ├── ManualTuningLabModal.tsx   # Classic Photo Helper
│   ├── DemoDropStage.tsx          # Interactive sample-folder drop animation
│   └── DemoWalkthroughBanner.tsx  # Slim Demo bar + non-sequential "Things to try" popover
└── App.tsx                # State orchestration & Smart Guardrail sheet
```

---

## Local Development

**Requirements:** Node.js 20+ (tested on Node 22) and npm.

```bash
# Install dependencies
npm install

# Start local dev server (http://localhost:5173)
npm run dev

# Run all 20 unit & edge-case stress tests
npm test

# Type-check and build production static bundle into dist/
npm run build

# Preview the exact production dist/ bundle locally (http://localhost:4173)
npm run preview
```

---

## Deployment (GitHub Pages)

This repository includes an automated GitHub Actions workflow at [.github/workflows/deploy-pages.yml](.github/workflows/deploy-pages.yml). Every push to `main` automatically runs `npm test` -> `npm run build` -> deploys `dist/` to GitHub Pages (configured with relative asset paths via `base: './'` in `vite.config.ts`).
