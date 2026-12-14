# Validation

The [current saved-word checks](#saved-voice-checks) cover 422 distinct patches. The earlier library and panel results below use smaller sets. [Control inventory](COVERAGE.md) · [Format](FORMAT.md) · [Cross-checks](RESEARCH.md#documented-forum-patches)

## Results

- On 2026-12-13, `npx tsc --noEmit` and `bun run check` passed. The latter ran 58 tests and built the offline page. Without private files, 43 tests passed and 15 data-dependent tests skipped. That public build predated the two built-in examples.
- The local manifest contained the original bytes of the 282-file library, 13 further forum patches and one resaved INIT, each exactly once. The diagram matched the local PNG. The HTML contained no absolute home directory.
- Comparing the original 160 patches with `9dbf25a` preserved all 11,369 available raw inputs, 5,542 normalized values, 4,639 selector codes and 426 modulation amounts. The separate DDS switch explains seven LFO 2 pitch discrepancies. The other 174 conflicts remain.
- `bun analyze --list sporty` returned one factory patch. The explicit and default INIT comparisons were identical. Sporty Bass differs from INIT in 41 interpreted readings and 9,811 bytes.
- Checks against the [published examples](FORMAT.md#sources) covered 66 levels, 36 switch readings and 16 modulation amounts in Sporty Bass, Starburst Keys and Crickets. Canada matched on seven tested fields and differed on two other published readings. The examples helped choose the mappings. Further checks cover Jupiter Res, Oscillatorfest Strings and Sad Sweep.
- The [original chart](https://europe1.discourse-cdn.com/flex017/uploads/udo_audio/original/1X/0284b270c323c91b446678d040537fe2149c643a.png) and reader agree on **320/320 checks**. Excluding edited D2 and F7 leaves 62 patches. Voice, binaural, arpeggiator and chorus agree in all 248 comparisons. All 22 pedal icons and 40 absences agree, as do ten active Unison numbers. Eleven errors in the [transcription](../scripts/infer.py) accounted for the previous differences. This chart comes from [another decoder](https://forum.udo-audio.com/t/patch-file-decoding/451/4) and helped identify the fields.
- All 14,066 mechanism positions in 282 TypeScript panel renders stayed within their travel limits. The 33 binaural-off files left PAN unknown. The master knob starts at minimum, rises to 0 dB on the first patch and stays there. All 727 nonzero amounts had a panel destination and appeared in Mod Assign with Values on. Three source labels remain ambiguous. Pressure Waves, Xtal Sphere and Hammered Strings each produced a warning for competing amounts.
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
| Same fields and files | 72 | 160 | 10,425 / 11,520 | 90.5% |
| Expanded inventory | 79 | 282 | 19,227 / 22,278 | 86.3% |
| Including additional patches | 79 | 305 | 20,807 / 24,095 | 86.4% |

The 379 additional readings on the same files consist of 320 LFO delays, 25 LFO 2 rates, 25 VCA depths, seven pitch depths, one unison label and one LFO 1 Once label. The 282-file inventory adds three enable flags and four tentative fields. It includes 8,870 selector labels, 10,357 levels, 815 raw words, 1,183 tentative readings, 239 conflicts, 811 unavailable fields and three unknown selectors. Excluding unavailable readings gives **19,227 of 21,467 (89.6%)**. The absent fields include 506 possible decay holds, 292 VCA enable or depth readings, eight VCF enables and five HPF settings.

Across 170 patches, the 239 conflicts comprise 146 drift, 52 feedback, 20 pitch bend, 14 ENV 2 attack, two PW / detune, two synced LFO 1 rates, two synced delay times and one delay level. All three unknown selectors occur in Cuboid. Its DDS destination and PWM source pairs are empty and its LFO 1 flags disagree.

## Additional patch checks

Adding 15 [forum files](RESEARCH.md#lfos-and-timing) and eight distinct [INIT bank](https://forum.udo-audio.com/t/global-patch-bank-initialization/3627) snapshots gives 305 distinct files. The reader maps all 747 nonzero modulation words to controls, including velocity → LFO 1 pitch amount in [Tom Tom](https://forum.udo-audio.com/t/super-6-percussion-toms/3556). The three competing amounts remain flagged.

Excluding files with revision 2 in the five later voice headers leaves 144 files. Of these, 41 have outer revision 8. The 128 INIT saves have identical panel readings, so counting the bank once leaves 34 revision 8 examples. Six show Once. Label or level coverage rises from 2,387 to 2,393 of 2,686 readings (88.87% to 89.09%). All 24 conflicts in this group concern pitch bend. Header revision alone cannot identify the firmware used to save a patch.

The [additional checks](RESEARCH.md#checks-across-305-patches) count saved data separately from panel coverage.

- **Panel.** Comparing 79 fields in 305 files against [the previous reader](https://github.com/brentvatne/super6-inspector/commit/5d98720) found no changes to raw values, normalized levels or missing inputs. The only changes to panel readings were six Once labels and one additional modulation route. The TypeScript renderer showed all 747 signed amounts on their target controls.
- **Modulation.** Of 747 assignments in 174 files, 733 match the amount and nine match a dedicated control. Three match the other amount for the same route, and two remain unexplained. Three Source 8 entries match both possible sources. These checks measure consistency with the saved coefficients.
- **Earlier cutoff-only reader.** In 41 revision 8 files, 245 of 246 left values matched. On the right, 181 matched a single prediction, 58 fell in the predicted interval and six lacked an independent velocity. The remaining value and the left mismatch both occurred in voice 6 of [Kick](https://forum.udo-audio.com/t/super-6-percussion-kick-drum/3558). Its saved pair is −6883 / −6880. The earlier model predicted 4041 / 4044–4045.
- **Waves.** Of 610 cycles, 111 match UDO files, 495 match reference shapes and two match community uploads. Cuboid’s LFO 1 cycle is blank. The DDS 1 cycle in [New Choir](https://forum.udo-audio.com/t/lets-share-our-custom-waveforms-here-are-32-of-mine/1941/5) remains unidentified. Thirteen patches select Noise but retain a UDO wave.

## Saved voice checks

On 2026-12-14 the [voice reader](../src/voices.ts) was checked against the 305 files plus 117 additional distinct saves. List, JSON and Markdown keep the panel setting separate from the [saved words](FORMAT.md#saved-voice-values). Depending on revision and Unison mode, 30–32 parameters have voice snapshots. The extra readings are not new panel controls.

| Saved words | Exact | In range | Mismatch | Input | Unchecked |
|---|---:|---:|---:|---:|---:|
| Voice records, all revisions | 94,246 | 321 | 144 | 603 | 1,958 |
| Of those, revision 8 | 9,564 | 92 | 20 | 84 | 68 |
| Shared delay, all revisions | 1,222 | 0 | 0 | 0 | 44 |

**94,567 of 94,711 checked voice words agree.** The 144 disagreements are 94 cutoffs, 26 DDS 2 pitches, 12 Super spreads, six decays and six LFO 2 triggers. The reader preserves these differences. A common pressure value fails on two saves with different inputs across voices. Forcing spread to zero whenever Super is off also fails.

The [delay checks](FORMAT.md#shared-delay-values) include 146 final words that differ from their bases. With the time and level bases hidden as well, the ordinary lookup predicts 323/323 eligible free times and 77/85 synced times. The eight sync exceptions are base disagreements, not modulation errors. All eight cases that distinguish level adjustment before or after time modulation favor the base time.

The tests replace target words with two different fills and compare predictions before scoring the original bytes. Declared inputs are not scored. A target can be hidden while related earlier words, other destinations or other voices remain available. The checks include repeated voices, and the same corpus informed the models. These are consistency tests, not independent samples of hardware behavior or a measure of firmware coverage.

## Limits

Hardware recall, physical calibration, native browser layout and file dialogs remain unverified. The checks used the CLI, library and generated markup. The inspector sends no MIDI and never rewrites patches.

Run the [research commands](RESEARCH.md#reproduce) for the independent byte checks. The local catalog and generated reports stay outside source control.
