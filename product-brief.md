# Digital Memory Rescue - Product Brief

> **Title:** Digital Memory Rescue *(an iPod `.ithmb` & Photo Cache recovery studio)*
> **Status:** v0.1 Launch-Ready
> **Companion QA Checklist:** [pre-release-qa-checklist.md](pre-release-qa-checklist.md)

---

## 1. Problem & Emotional Context

People who search for an `.ithmb` reader aren't casual file-format hobbyists. They usually just unearthed an old hard drive, iTunes backup, or 15-year-old iPod containing an `iPod Photo Cache` folder - often the **only surviving copy** of childhood, family, or early-2000s photos whose originals are long gone.

Today, their recovery experience is hostile:
- Paid or abandoned 2010s desktop shareware with broken macOS/Windows compatibility
- Unsigned binaries that trigger OS malware warnings
- Sketchy web converters asking users to **upload private personal photos to unknown servers**
- Obscure Python/C command-line scripts unusable by non-engineers

## 2. Product Thesis

**This is not a "file converter." It is a zero-knowledge, zero-friction digital memory rescue tool.**

A user should be able to drag in either an entire `iPod Photo Cache` folder *or* stray `.ithmb` files, immediately see their forgotten photos come back to life right in the browser, verify that zero bytes ever left their computer, rename any photo inline if desired, and save them cleanly with original filenames and albums restored whenever a `Photo Database` is present.

## 3. Target Users & Dual Audience

| Audience | Context | What "Great" Looks Like |
|---|---|---|
| **Primary User (Memory Rescuer)** | Found an `iPod Photo Cache` folder or orphaned `.ithmb` files on an old Mac/PC/iPod. | Drop folder -> instant gallery of recovered photos -> download all as a clean ZIP (with original names and albums if available), with unmistakable proof of local-only privacy. |
| **Secondary Audience (Evaluator / Visitor)** | Evaluating product judgment, UX craft, and technical execution in 60 seconds without owning an `.ithmb` file. | One-click **Demo Mode** that shows messy sample `.ithmb` files turning into viewable photos through the exact same real binary decoder pipeline - demonstrating both modern JPEG-wrapped and classic raw-pixel formats. |

## 4. Key Discovery from Real-World Format Spike

Inspecting a real `iPod Photo Cache` folder immediately disproved a naive engineering assumption: **`.ithmb` is not a single format.** There are two distinct generations in the wild:

1. **Modern iTunes/iOS Photo Cache (`F00/T149.ithmb` + `Photo Database`):**
   - Each `.ithmb` file is a JFIF/JPEG image (e.g., `1280×720`) hidden behind an `.ithmb` extension.
   - The companion `Photo Database` (`mhfd` binary tree) maps each opaque `:F18:T116.ithmb` back to the **original filename** (including Unicode/CJK names), **album name**, and **photo timestamps**.
2. **Classic iPod Raw Pixel Packs (`F1028_1.ithmb`, `F3004_1.ithmb`, etc.):**
   - Multi-image concatenated binary blobs containing uncompressed raw pixel buffers (`RGB565LE`, `RGB565BE`, `UYVY`/`YUV422`, `RGBA`) at fixed iPod-model resolutions (e.g., `130×88`, `220×176`, `320×240`, `720×480`).
   - Can be decoded via `Photo Database` correlation IDs, filename convention (`F<formatId>_*.ithmb`), or manual dimension/format matching when orphaned.

Supporting **both** cleanly - while auto-detecting the format from magic bytes, `Photo Database`, and filename - turns a trivial rename script into a genuinely universal recovery tool.

## 5. v0.1 Scope

### Must-Have (Shipped & Verified)
- [x] **Drop anything entry:** Drag-and-drop or pick an entire `iPod Photo Cache` folder, multiple `.ithmb` files, or a `Photo Database` + `.ithmb` pair, with an expandable visual *"Not sure what to upload?"* guide.
- [x] **Auto-detection & Dual Decoder Engine:**
  - Instant JPEG-wrapped `.ithmb` decoding (magic-byte detection `FF D8 FF`) - works with or without `Photo Database`.
  - Classic raw pixel `.ithmb` decoding (`RGB565` LE/BE, `UYVY`/YUV422, `RGBA8888`) when paired with `Photo Database` **or** using standard Apple format filenames (`F1016`, `F1024`, `F1028`, `F1029`, `F1055`, `F1060`, `F3001`, `F3004`, etc.). *Verified against spec-accurate synthetic fixtures since the founder's real archive is modern JPEG-wrapped.*
  - `Photo Database` (`mhfd`/`mhii`/`mhni`/`mhod`/`mhba`) parser to recover **original filenames** (including CJK/Unicode), **album groupings**, and **dimensions/offsets** when present.
- [x] **Recovery Gallery & Lightbox:**
  - Mac OS X Aqua × 35mm Light Table contact sheet (plus Compact Grid toggle) with pinned toolbar/sidebar for 90+ photo archives and Lightbox zoom inspection (`←` / `→` stepping + single-photo save).
- [x] **Inline Rename, Multi-Select & Format Choice:**
  - Click any recovered photo's clean extension-free name to rename inline; check specific frames for partial export or single-photo save; pick **`Format: Original / All as JPG / All as PNG`** with in-RAM Canvas conversion and native OS Save As (`showSaveFilePicker` with browser-download fallback).
- [x] **Batch Export & Second-Run Guardrail:**
  - One-click **Export Roll (.zip)** - flat folder by default (zero duplicate files, collision-safe cross-platform deduplication), plus opt-in **By album** with an inline `i` tooltip explaining iPod's playlist-style albums.
  - Strict RAM-only state (zero disk trace) paired with a **Smart Guardrail** confirmation sheet when replacing/clearing unexported real rolls.
- [x] **Privacy & Trust Layer:**
  - Plain-English *"Private by design"* guarantee backed by zero-network production bundle audit (`0` external URLs, `0` post-load requests, works offline).
- [x] **Empty State First + Interactive Demo Mode:**
  - Opens to a pure, calm utility drop zone. Clicking **`✦ Enter Demo`** opens an interactive **Demo Drop Stage** showing messy `.ithmb` files turning into viewable photos, followed by a slim Demo bar with a non-sequential **`Things to try ▾`** popover.

### Stretch Goal (Shipped)
- [x] **Manual Escape Hatch ("Classic Photo Helper") for Renamed Classic Raw Files:**
  - For older classic raw `.ithmb` files that have *both* lost their `Photo Database` *and* been renamed away from Apple's `F####` convention, auto-selects the top **Best match** iPod model with a plain-English intro and collapses symptom-driven manual fine-tuning (`Still looks scrambled? Fine-tune manually`) by default. Included directly inside Demo Mode (`mystery_ipod_2005.ithmb`).

### Explicit Non-Goals (Not in v0.1)
- ❌ **No backend, accounts, cloud storage, or analytics tracking personal files.**
- ❌ **No photo editing, filters, AI upscaling, or "restoration" filters** - faithful archival recovery comes first.
- ❌ **No direct USB/iPod device mounting** - users select files/folders from Finder/Explorer.
- ❌ **No HEIC/video transcoding or iTunes backup (`.mbdb`) extraction** - strictly scoped to `.ithmb` & `Photo Database`.

## 6. Success Criteria

1. [x] Recovers all **90/90** real `.ithmb` photos from a real 2012 `iPod Photo Cache` with original CJK/ASCII filenames & albums intact in < 3 seconds.
2. [x] Accurately decodes classic raw `RGB565` (LE/BE) and `UYVY` multi-photo `.ithmb` packs (verified with **20/20** automated Vitest unit & stress tests + synthetic fixtures).
3. [x] Passes our structured 4-Bucket Pre-Release QA & Offline Stress Test ([pre-release-qa-checklist.md](pre-release-qa-checklist.md)) with 0 console errors and 0 post-load network requests on the production build.
4. [x] Clean static build ready for automated GitHub Pages deployment.
