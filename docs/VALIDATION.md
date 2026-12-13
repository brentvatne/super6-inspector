# Validation

Checked on 2026-12-12 with the local library, Bun CLI and TypeScript reader. [Control inventory](COVERAGE.md) · [Format](FORMAT.md) · [Cross-checks](RESEARCH.md#cross-checks)

## Results

- `npx tsc --noEmit` and `bun run check` passed. The latter ran 46 tests with 1,359 assertions and built the offline page. With private files removed, 31 tests passed and 15 data-dependent tests skipped. The public build contained no bundled patches or manual artwork.
- The [DDS 2 tune check](RESEARCH.md#controls-and-travel) matched 128/128 short pitch bases exactly and 21/21 long voice medians within one unit. The reader shows 148 estimates in semitones. Eleven LFO cases and one out-of-range input stay raw. They all count as raw fields in the coverage totals.
- The production manifest contained the original bytes of all 160 files, once each. The embedded Desktop diagram matched the local PNG and the HTML contained no absolute home directory.
- On the original 151 files, all 10,715 raw values available at `c982deb`, 4,818 normalized levels, 4,374 known selector codes and 377 signed modulation amounts were preserved. The [source 8 check](RESEARCH.md#documented-forum-patches) changes 38 labels to Bend right. Three older HPF coefficients became readable. A common LFO 2 rate scale changed 129 travel estimates. Two older filter depths and one PW / detune setting gained estimates. All 107 disputed drift readings now show the stored panel fraction alongside the voice depth.
- `bun analyze --list sporty` returned one factory patch. The explicit and default INIT comparisons were identical. Sporty Bass differs from INIT in 41 mapped readings and 9,811 bytes. A comparison includes meaning changes such as the reversal of cross modulation in Sync.
- Checks against the [published examples](FORMAT.md#sources) covered 66 levels, 36 switch readings and 16 modulation amounts in Sporty Bass, Starburst Keys and Crickets. The Canada test checked seven matching fields. Two additional fields differ from the published Canada example. The references guided the mapping. Further checks cover Jupiter Res, Oscillatorfest Strings and Sad Sweep.
- All 7,979 mechanism positions in 160 TypeScript panel renders stayed within travel limits. With a simulated clock, the master knob reached the 0 dB mark in 315 ms and stayed there across subsequent selections. Reduced motion applied the final position immediately. All 426 nonzero signed amounts appeared in the generated Mod Assign markup with Values on. Of these, 425 have a panel destination. Cowbell’s remaining destination is tentatively labelled VCA level. All 20 binaural-off panels leave PAN unknown. Pressure Waves, Xtal Sphere and Hammered Strings each produce one warning for competing amounts.
- The [MIDI audit](MIDI.md) returned no reference value for unresolved switches or partial trigger readings. All 39 distinct NRPN addresses matched their CC counterpart plus 1024.

## Corpus

Count each SHA-256 once. These are files, not independent hardware trials. Six records in a file represent related voice states. The 25 long files come from ST49 and the UDO forum. Amounts include 425 entries in the first block and one in the extension.

| Source | Files | HPF Off / Fix / Track | Files with amounts | Amounts | Feedback conflicts | Drift conflicts |
|---|---:|---:|---:|---:|---:|---:|
| INIT | 1 | 1 / 0 / 0 | 0 | 0 | 0 | 0 |
| Factory | 64 | 54 / 8 / 2 | 39 | 169 | 38 | 64 |
| Patch Pack 01 | 64 | 56 / 4 / 4 | 30 | 95 | 6 | 40 |
| Hazel Mills | 6 | 3 / 3 / 0 | 3 | 23 | 2 | 1 |
| ST49 | 16 | 12 / 2 / 2 | 16 | 90 | 0 | 2 |
| [UDO forum](RESEARCH.md#documented-forum-patches) | 9 | 1 / 8 / 0 | 9 | 49 | 0 | 0 |
| **Total** | **160** | **127 / 25 / 8** | **97** | **426** | **46** | **107** |

The reader gives an inferred label or level without a detected conflict for **10,046 of 11,520 readings (87.2%)**. Count one reading per tracked field per file, including controls that are inactive in the current mode. The 72 fields across 160 files yield 4,639 selector labels, 5,407 levels, 501 raw readings, 640 candidates, 181 conflicts, 151 unavailable fields and one unconfirmed unison size. The unavailable fields are 148 older LFO 2 VCA depths and three older HPF settings.

Restricting both counts to the same 71 fields and original 151 files gives 9,482 of 10,721 (88.4%), up from 9,176 (85.6%) before the forum examples. Two relative levels account for 302 additional readings and DDS 1 Noise accounts for four. The new LFO 2 VCA field is raw or unavailable throughout. The coverage percentage excludes controls for which no field has been identified. It does not measure correctness on hardware.

Of the 181 conflicts across 120 files, 107 concern drift, 46 feedback, 11 ENV 2 attack, seven LFO 2 pitch and six pitch bend. Glass Arp accounts for two synced timings, SuperBooth Maj3rd Arp for delay level and VELtoVCFDDS2 for PW / detune. These are inconsistencies in stored state. No recall precedence has been established.

## Limits

Hardware recall, physical calibration, native browser layout and file dialogs remain unverified. Earlier simulated DOM checks covered the empty and populated builds. The final verification used the CLI, library and direct inspection of the build output. The inspector sends no MIDI and never rewrites patches.

Run the [research commands](RESEARCH.md#reproduce) for the independent byte checks. The local catalog and generated reports stay outside source control.
