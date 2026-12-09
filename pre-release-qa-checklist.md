# Pre-Release QA Checklist - Digital Memory Rescue (v0.1)

> **Purpose:** Project-specific pre-release verification checklist using the 4-Bucket Pre-Release QA Framework.
> **Status:** Passed & Verified

---

## Bucket 1: Break the Inputs (Messy Real-World Files)
*Goal: Prove the app never crashes, freezes, or misleads users when given broken, partial, or cross-platform backups.*

- [x] **0-byte empty `.ithmb` file (`empty_zero.ithmb`)** - Skipped with plain-English warning in `Archive Notes`; does **not** falsely open Classic Photo Helper.
- [x] **Tiny corrupt junk `.ithmb` (`corrupt_junk.ithmb`, 20 bytes)** - Skipped with plain-English warning; does **not** crash or open Classic Photo Helper.
- [x] **Truncated classic `F####_1.ithmb` file** - Detected as smaller than one full frame and reported cleanly.
- [x] **macOS hidden resource forks (`._T149.ithmb`)** - Silently ignored during intake so Finder backups never produce scary false errors.
- [x] **Corrupted / truncated `Photo Database` (`mhfd`)** - Chunk headers and lengths are bounds-checked; malformed headers warn cleanly and never throw `RangeError` or hang.
- [x] **Mismatched `Photo Database`** - Valid `.ithmb` files still decode cleanly using filename fallbacks even when the database references completely different photos.
- [x] **Renamed classic raw `.ithmb` (`old_renamed_2005.ithmb` / `mystery_ipod_2005.ithmb`)** - Opens Classic Photo Helper with ranked `Best match` presets and collapsed manual fine-tuning.
- [x] **Cross-platform & Unicode filenames** - CJK (`2012_东京旅行.ithmb`), emoji, trailing dots/spaces, Windows reserved names (`CON`, `NUL`, `AUX`, `COM1`), and >140-char filenames sanitize cleanly without losing extensions.

## Bucket 2: Break the Scale (Real Archive Volume)
*Goal: Prove the UX and export engine hold up beyond a 6-photo demo.*

- [x] **Real 90-photo 2012 `iPod Photo Cache`** - All 90 frames recovered with original CJK/ASCII names and albums; pinned top toolbar (`+ Open… ▾`, `Format:`, `Export Roll`) and pinned sidebar remain reachable while scrolling.
- [x] **150-photo stress batch with duplicate names & overlapping albums** - Automated unit test verifies 150 unique flat-export paths (`000.jpg`, `000 (2).jpg`, …) and 225 unique album-folder paths with accurate duplicate-copy counts.
- [x] **Unsaved edits protection (Second-Run Guardrail)** - Editing a filename and clicking `Clear Table` or `+ Open…` triggers the Smart Guardrail sheet (`4 recovered photos`, `1 renamed file`) instead of silently wiping RAM.

## Bucket 3: Audit the Invisible Trust Promise (Zero-Upload Privacy)
*Goal: Prove the high-stakes promise a user cannot see just by watching conversion work - that zero bytes of personal photos ever leave their device.*

- [x] **Source audit (`src/` and `index.html`)** - Verified `0` `fetch()`, `XMLHttpRequest`, `WebSocket`, `sendBeacon`, external font CDNs, or analytics scripts.
- [x] **Compiled production bundle audit (`dist/`)** - Verified `0` external URLs and `0` leaks of dev-only tooling.
- [x] **Live post-load network monitoring** - Production build (`vite preview`) loaded 3 local static files (`index.html`, 1 `.js`, 1 `.css`) and fired **0 network requests** during Demo Mode, 7-file mixed upload, Classic Photo Helper rescue, inline renaming, and PNG format switching.
- [ ] **Final human spot-check (recommended after deploy)** - Load the live GitHub Pages URL, turn off Wi-Fi, and run Demo Mode + a real folder drop once.

## Bucket 4: Test the Production Build Artifact (Not Just Dev Mode)
*Goal: Prove the exact packaged files shipped to GitHub Pages work identically to local dev.*

- [x] **Automated test suite** - `npm test` -> **20/20** Vitest tests passing in ~350 ms.
- [x] **Strict TypeScript + Vite production build** - `npm run build` (`tsc -b && vite build`) succeeds with 0 errors and outputs compact `dist/` assets (`~95 KB` gzipped JS, `~8 KB` gzipped CSS).
- [x] **Live browser torture test on `vite preview` (`http://127.0.0.1:4173/`)** - Full end-to-end flow (Empty State -> Demo Drop -> Slim Demo Bar & `Things to try` -> 7-file corrupt/CJK/classic upload -> Classic Photo Helper rescue -> inline rename -> `All as PNG` -> Smart Guardrail sheet) completed with **0 console errors** and **0 page errors**.

---

## Automated Verification
- Core unit & stress test suite: [src/core/core.test.ts](src/core/core.test.ts)
