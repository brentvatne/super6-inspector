# Validation

Checked on 2026-12-12 in Vancouver with the local library, Bun CLI and TypeScript reader. [Control inventory](COVERAGE.md) · [Format](FORMAT.md) · [Cross-checks](RESEARCH.md#documented-forum-patches)

## Results

- `npx tsc --noEmit` and `bun run check` passed. The latter ran 53 tests and built the offline page. Without private files, 38 tests passed and 15 data-dependent tests skipped. A public build contained no patches or private artwork.
- The local manifest contained the original bytes of all 282 distinct files exactly once. The diagram matched the local PNG. The HTML contained no absolute home directory.
- Comparing the original 160 patches with `9dbf25a` preserved all 11,369 available raw inputs, 5,542 normalized values, 4,639 selector codes and 426 modulation amounts. The separate DDS switch explains seven LFO 2 pitch discrepancies. The other 174 conflicts remain.
- `bun analyze --list sporty` returned one factory patch. The explicit and default INIT comparisons were identical. Sporty Bass differs from INIT in 41 interpreted readings and 9,811 bytes.
- Checks against the [published examples](FORMAT.md#sources) covered 66 levels, 36 switch readings and 16 modulation amounts in Sporty Bass, Starburst Keys and Crickets. Canada matched on seven tested fields and differed on two other published readings. The examples helped choose the mappings. Further checks cover Jupiter Res, Oscillatorfest Strings and Sad Sweep.
- Against the [factory overview](https://europe1.discourse-cdn.com/flex017/uploads/udo_audio/original/1X/0284b270c323c91b446678d040537fe2149c643a.png), 237 of 248 switch readings agreed (95.6%). Excluding the two edited cells leaves 62 patches. Arpeggiator matched 62, voice assignment and binaural each matched 60, and chorus matched 55. All four matched on 51 of 62 patches. The [transcription](../scripts/infer.py) helped identify these fields, so agreement is an optimistic proxy for these switches. There have been no controlled hardware comparisons.
- All 14,063 mechanism positions in 282 TypeScript panel renders stayed within their travel limits. The 33 binaural-off files left PAN unknown. The master knob starts at minimum, rises to 0 dB on the first patch and stays there. All 727 nonzero amounts had a panel destination and appeared in Mod Assign with Values on. Three source labels remain ambiguous. Pressure Waves, Xtal Sphere and Hammered Strings each produced a warning for competing amounts.
- The [MIDI audit](MIDI.md) gave no reference value for unresolved switches or partial trigger readings. All 39 distinct NRPN addresses matched their CC counterpart plus 1024.

## Corpus

The 348 files yielded 282 distinct SHA-256 digests. The first source supplies the name and bank for each duplicate. Mega contributed 65 of 128 files, including one revision 2 file and 64 revision 6 files. Spring added 40 of 43. The 146 short files use revisions 2 (7), 3 (1), 4 (137) and 5 (1). The 136 long files use revisions 6 (94), 7 (13) and 8 (29). Voice records within a patch are related observations.

| Source | Files | HPF Off / Fix / Track | Files with amounts | Amounts | Feedback conflicts | Drift conflicts |
|---|---:|---|---:|---:|---:|---:|
| INIT | 1 | 1 / 0 / 0 | 0 | 0 | 0 | 0 |
| Factory | 64 | 54 / 8 / 2 | 39 | 169 | 38 | 64 |
| Patch Pack 01 | 64 | 56 / 4 / 4 | 30 | 95 | 6 | 40 |
| Hazel Mills | 6 | 3 / 3 / 0 | 3 | 23 | 2 | 1 |
| ST49 | 16 | 12 / 2 / 2 | 16 | 90 | 0 | 2 |
| [UDO forum](RESEARCH.md#documented-forum-patches) | 9 | 1 / 8 / 0 | 9 | 49 | 0 | 0 |
| [Note Delay Bounce](https://forum.udo-audio.com/t/note-to-delay-time-modulation-not-really-working-as-expected-desktop-model/3348/9) | 1 | 0 / 1 / 0 | 1 | 4 | 0 | 0 |
| [Elements](https://forum.udo-audio.com/t/16-patches-from-elements-collection/3798) | 16 | 4 / 12 / 0 | 15 | 170 | 0 | 0 |
| [Mega](https://www.udo-audio.com/super-6-support) | 65 | 55 / 6 / 4 | 33 | 93 | 6 | 29 |
| [Spring](https://www.udo-audio.com/super-6-support) | 40 | 36 / 3 / 1 | 20 | 34 | 0 | 10 |
| **Total** | **282** | **222 / 47 / 13** | **166** | **727** | **52** | **146** |

## Coverage

Count one reading per tracked field per file. A selector label or relative level counts only when there is no detected conflict. A partial label such as Triggered counts once. Inactive fields count. Estimates attached to raw words stay in the raw category. The result excludes settings with no identified field and does not measure accuracy on hardware.

| Comparison | Fields | Files | Inferred | Coverage |
|---|---:|---:|---:|---:|
| Previous reader | 72 | 160 | 10,046 / 11,520 | 87.2% |
| Same fields and files | 72 | 160 | 10,424 / 11,520 | 90.5% |
| Expanded inventory | 79 | 282 | 19,224 / 22,278 | 86.3% |

The 378 additional readings on the same files consist of 320 LFO delays, 25 LFO 2 rates, 25 VCA depths, seven pitch depths and one unison label. The expanded inventory adds three enable flags and four tentative fields. It includes 8,867 selector labels, 10,357 levels, 815 raw words, 1,186 tentative readings, 239 conflicts, 811 unavailable fields and three unknown selectors. Excluding unavailable readings gives **19,224 of 21,467 (89.6%)**. The absent fields include 506 possible decay holds, 292 VCA enable or depth readings, eight VCF enables and five HPF settings.

Across 170 patches, the 239 conflicts comprise 146 drift, 52 feedback, 20 pitch bend, 14 ENV 2 attack, two PW / detune, two synced LFO 1 rates, two synced delay times and one delay level. All three unknown selectors occur in Cuboid. Its DDS destination and PWM source pairs are empty and its LFO 1 flags disagree.

## Limits

Hardware recall, physical calibration, native browser layout and file dialogs remain unverified. The checks used the CLI, library and generated markup. The inspector sends no MIDI and never rewrites patches.

Run the [research commands](RESEARCH.md#reproduce) for the independent byte checks. The local catalog and generated reports stay outside source control.
