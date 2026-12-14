# Super 6 Inspector

A browser patch visualizer for UDO Super 6 `.s6` files. Browse patches, inspect stored waveforms and envelopes, compare values, and examine the original bytes. Everything runs locally. No MIDI connection or file upload.

The inspector opens on **INIT File**, the saved patch supplied with Super 6 XOS 1.6. Select **Example patch: Try “Triplet Pad”** (A2, slot 3) or open your own patches. Press `I` to switch to INIT File and again to return to your patch. Press `/` and choose **INIT Setup** for the separate Manual mode control positions.

The browser and command line share the same TypeScript reader and library. The [control inventory](docs/COVERAGE.md) lists what the reader can infer and what remains unknown.

```sh
# Install development dependencies.
bun install
```

```sh
# Build a self-contained browser file.
bun run build
```

```sh
# Open the app on macOS.
open dist/index.html
```

Click the patch name or press `/` to search. You can skip letters in a name, such as `sprhrns` for SuperHorns. Use `←` / `→` or `K` / `J` to step through patches. If no INIT file is loaded, `I` toggles between your patch and INIT Setup instead. Known positions animate unless reduced motion is on.

Use `⌘K` or `Ctrl+K` for commands, including file and folder imports. Press `?` for shortcuts.

## Additional information

<details>
<summary><strong>Features and limits</strong></summary>

- `P` selects Panel. Hold Shift for secondary functions or press `S` to latch them. Press the active view key (`P`, `S`, `M` or `L`) again to return to the previous view.
- Click the route by the patch name or press `M` to toggle Mod Assign. Use `↑` / `↓` for routes and `←` / `→` or `K` / `J` for patches. Press Esc to return to Panel.
- In Mod Assign, click the LED mode in the header or the Mod Amount encoder. Routing lights the selected source and destination. Amount uses the LEDs as a signed meter. Underlines identify the selected keys.
- `V` toggles Values across Panel, Shift and Mod Assign. Shift keeps its orange function labels alongside the primary readings. Mod Assign adds the signed amount below the encoder. INIT Setup shows approximate fader positions.
- `L` opens List on Parameters. Select a row for evidence, or open List on INIT Setup for the physical control positions and a link to the manual.
- For supported parameters, List separates the panel setting from [saved voice values](docs/FORMAT.md#saved-voice-values) and shared delay values. JSON and Markdown include the same checks. A match describes the file, not the sound.
- List → Mod shows saved routes. Select a row to see it on the panel.
- In List → Compare, click the comparison patch to search all packs. Choosing a result leaves the main patch and its filters in place. Comparison uses exact raw values, overlays stored waves and counts differing bytes, including unmapped regions.
- Export JSON, Markdown or the unchanged original `.s6` file.
- The reader accepts revisions 2–5 at 36,224 bytes and 6–8 at 36,416 bytes.
- Levels run from 0 to 10, or −10 to +10 for signed LFO 2 filter and amplifier depths. An ≈ marks an estimate, including tempo in BPM and DDS 2 tuning in semitones from center. The reader keeps the original values alongside estimates.
- Envelope shapes are schematic. Saved modulation amounts may be inactive. See the [format evidence](docs/FORMAT.md) for offsets and limits.
- Identical file contents are loaded once. The first import supplies the displayed name and bank. Folder imports preserve bank paths; individual file imports cannot recover the enclosing bank.
- The browser saves imported files in IndexedDB and restores them on your next visit. Use **Forget saved patches** in Commands to clear those copies. Keep your originals in case the browser clears site data.
- There is no editing, audio synthesis or hardware verification.
- `dist/index.html` embeds the configured patches and diagram. Keep it private unless you have redistribution permission.

</details>

<details>
<summary><strong>Command-line reader</strong></summary>

```sh
# Print decoded values and provenance as JSON. Reads files without changing them.
bun analyze ../patch_banks/e1/p2_Sporty_Bass_MJ.s6
```

Each parameter includes its `kind`, stored `raw` value, displayed `value`, confidence and evidence. An optional `estimatedPosition` runs from 0 to 1. Conflicting words stay separate.

```sh
# Find matching patches in the configured library.
bun analyze --list sporty
```

```sh
# Print the manual setup and the saved INIT file.
bun analyze --init
```

```sh
# Compare mapped values with the saved INIT file.
bun analyze --compare ../patch_banks/e1/p2_Sporty_Bass_MJ.s6
```

Use `bun analyze --midi-audit path/to/patch.s6` to compare inferred readings with UDO’s controller tables offline. See [MIDI limits](docs/MIDI.md).

Add a second path after `--compare` to replace the default INIT comparison. Each input produces one JSON object. Failures are printed to stderr and return a nonzero exit status.

</details>

## Contributing

<details>
<summary><strong>Development and verification</strong></summary>

Requires Bun and a current browser. The app uses TypeScript and browser APIs without a UI framework.

```sh
# Run TypeScript checks, reader tests and the production build.
bun run check
```

```sh
# Build and serve locally; exits after two hours or Ctrl+C.
bun run dev
```

The server uses `http://127.0.0.1:4173`. Run the build again after source changes; there is no watcher.

The public build uses original text and scale drawings based on the [Desktop hardware](https://www.udo-audio.com/super-6-desktop). Run `bun run build --public` to omit private patches and manual artwork. For optional local vector legends, install Poppler and run `bun scripts/legends.ts /path/to/UDO-Super-6-Manual.pdf` with [the v1.4 manual](https://files.kraftmusic.com/media/ownersmanual/UDO_Audio_Super_6_Owners_Manual_v14.pdf#page=18).

The public build bundles only the XOS 1.6 INIT file and Triplet Pad. The local build also reads `patch-sources.local.json`, an array of sources with `id`, display `name` and a file or folder `path` relative to that configuration. Set `init` to true on a file to override the bundled INIT locally. An optional Desktop manual crop at `public/desktop-init.png` appears only in local builds. Without a configuration, the local build includes `../patch_banks` if present.

The factory tests run when `../patch_banks` exists. They check all 64 files and compare 66 continuous readings, 36 enumeration readings and 16 modulation amounts against three published screenshots. A fourth readout covers seven settings in Canada. The references guided the mappings, so these checks measure regressions. See [validation](docs/VALIDATION.md) and [patch research](docs/RESEARCH.md).

Add mappings in `src/schema.ts` only when supported by evidence. Preserve unresolved values, document provenance, and test independently observed readings. `src/patch.ts` reads files, `src/library.ts` handles selection and filtering, and `src/desktop.ts` describes the Desktop panel and modulation rows. Keep browser rendering and file pickers in `src/app.ts`.

</details>

## License

No software license has been selected. Factory patches remain the property of their respective rights holders and are excluded from source control.
