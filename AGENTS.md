# Project Rules: Text Adventure Prototype

## Architecture
- Keep `src/engine.js` and `src/parser.js` 100% pure JavaScript with zero DOM, `window`, `fetch`, or `localStorage` references so they run directly in Node tests.
- Never hardcode room IDs, item names, or puzzle solutions inside `src/`. All content, meter parameters, AI messages, carry-over rules, `act3Override` blocks, and chapter transitions must be read from `data/act*.json`:
  - `data/act1_kestrel.json` (Act 1 — *Decaying Orbit*, meter: `ALT` in `KM`)
  - `data/act2_station.json` (*Echo in Orbit*, meter: `PWR` in `%`, with `act3Override`, `act2Transition`, and `act3Finale`)
  - `data/act2_botanical.json` (*Overgrown Outpost*, meter: `O2` in `%`, with `act3Override`, `act2Transition`, and `act3Finale`)
- Every playthrough forms a complete 3-act arc:
  - **Orbit-First:** Act 1 (`act1_kestrel` Clean Break) -> Act 2 (`act2_station`) -> Act 3 (`act2_botanical` with `act3Override`) -> Recovery Rover finale.
  - **Surface-First:** Act 1 (`act1_kestrel` Crash Landing) -> Act 2 (`act2_botanical`) -> Act 3 (`act2_station` with `act3Override`) -> Recovery Rover finale.
- Store mutable session state in a single serializable object (`chapterId`, `currentRoom`, `inventory`, `carriedItemDefs`, `roomItems`, `unlockedExits`, `flags`, `globalFlags`, `completedChapters`, `usedTargets`, `triggeredWarnings`, `meter`, `turnCount`, `status`, `pendingNextChapter`).
- Tiered Recovery Rover finales compute completion percentage from `globalFlags` (`40%` base + `signal_traced` 10% + `core_purged` 20% + `vines_pacified` 10% + `storm_silenced` 20%) and resolve to `won_total_containment`, `won_partial_containment`, or `won_contaminated_escape` with a `MISSION DEBRIEF` block.

## Supported Commands
- Movement: `go <dir>` plus shorthand (`n`, `s`, `e`, `w`, `u`, `d`) and nautical aliases (`fore`, `aft`, `port`, `starboard`).
- Inspection: `look` (`l`), `examine <target>` (`x <target>`).
- Inventory & Puzzles: `take <item>`, `drop <item>`, `inventory` (`i`), `use <item> on <target>`, `use <target>` (for itemless/repeatable targets such as `use scrubber`), `unlock <dir>`, `wait` (`z`).
- Chapters: `continue` (`next`) to transition when `pendingNextChapter` is set.
- Utility: `help`, `save`, `load`, `restart`.

## Writing & UI
- Keep game prose concise, grounded, and written in second-person present tense.
- Render output in a clean, accessible, high-contrast terminal UI with a sticky status bar (current Act badge `ACT 1`/`ACT 2`/`ACT 3`, chapter title, room, dynamic percentage-colored meter gauge, inventory count), auto-scrolling log history, distinct styling for `TUG-OS:`, `ORPHEUS-7:`, `[ALTITUDE/POWER/O2 ...]` alerts, and `MISSION DEBRIEF` cards, a clickable "Continue to Next Act" chip on chapter completion, and up/down arrow command history.

## Verification
- After any change to `src/` or `data/act*.json`, run `npm test` to confirm all 3-act routes (Orbit-First 100%, Surface-First 100%, Partial Containment, Contaminated Escape, and meter failures across all chapters) pass with zero errors.
