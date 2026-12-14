# Super 6 patch format evidence

See the [Desktop control inventory](COVERAGE.md) for unsupported settings, confidence and suggested hardware checks. Header revisions 2, 3, 4 and 5 use 36,224 bytes. Revisions 6–8 use 36,416. The reader requires the observed revision and length pair, declared length, stride, signature and six internal block headers. The [additional checks](VALIDATION.md#additional-patch-checks) extend the [282-file inventory](VALIDATION.md#corpus) to 305 distinct files. Hardware validation is still open.

## Sources

The primary evidence is MOOGelPackung's [patch decoding thread](https://forum.udo-audio.com/t/patch-file-decoding/451): screenshots of E2 Sporty Bass, C3 Starburst Keys and G3 Crickets, plus a factory overview. No decoder source was provided there. The detailed screenshots correspond to `e1/p2_Sporty_Bass_MJ.s6`, `c1/p3_Starburst_Keys_DZ.s6` and `g1/p3_Crickets_BC.s6` in this corpus.

- [Sporty Bass readout](https://europe1.discourse-cdn.com/flex017/uploads/udo_audio/original/1X/4642fec2eabc21f534f114f31be4351630a96e3e.png)
- [Starburst Keys readout](https://europe1.discourse-cdn.com/flex017/uploads/udo_audio/original/1X/53b93dc4092d8947328f3007b3e42a14cf4ef197.png)
- [Crickets readout](https://europe1.discourse-cdn.com/flex017/uploads/udo_audio/original/1X/e5e835439d4ea899c1376d454f4855143b900ecc.gif)
- [Factory overview](https://europe1.discourse-cdn.com/flex017/uploads/udo_audio/original/1X/0284b270c323c91b446678d040537fe2149c643a.png)

The [Sunny Synths example on page 36](https://www.sunnysynths.com/_files/ugd/48bb89_d281bad50bfa47c29404b533fe1a98a8.pdf?index=true#page=36) shows `e1/p3_Canada_MJ.s6`. The local copy agrees on wave slot C, DDS 2 mode and tune, HPF Fix, ENV 1 source, low-pass cutoff and resonance. The displayed mix and fixed cutoff are zero. The local file stores 16544 and 17367 respectively. This comparison supports the mode labels only for matching settings.

Other [Sunny Synths examples](https://www.sunnysynths.com/_files/ugd/48bb89_d281bad50bfa47c29404b533fe1a98a8.pdf?index=true#page=37) match Jupiter Res on DDS 1 saw, 8′ range and DDS 2 triangle. [Oscillatorfest Strings](https://www.sunnysynths.com/_files/ugd/48bb89_d281bad50bfa47c29404b533fe1a98a8.pdf?index=true#page=20) matches the saved saw, distinct from the edited triangle in the screenshot. The [factory C4 pedal report](https://forum.udo-audio.com/t/firmware-update-release-date/309/120) is consistent with Sad Sweep’s positive pedal → cross modulation amount. [UDO confirmed a change in pedal response](https://forum.udo-audio.com/t/firmware-update-release-date/309/124), so the report supplies no calibration.

[WebPatcher](https://github.com/trondolsen/js-webpatcher) exposes MIDI controls rather than this file reader. [Sunny Synths](https://www.sunnysynths.com/_files/ugd/48bb89_03bdc8e29b0a4ea3a4ba4d8bac4b0aa4.pdf) offers a commercial editor with file-loading support; no reusable decoder source was found. [SynthyCraft Patch Studio](https://synthycraft.gumroad.com/l/super6patchstudio) explicitly says its disk features move whole files without decoding their parameters. UDO has [offered to email the patch structure](https://forum.udo-audio.com/t/super-6-editor/813?page=2); obtaining that structure would be the most direct way to expand coverage.

## Container

All offsets below are absolute, zero-based bytes. Multibyte values are little-endian.

| Offset | Size | Observation |
|---|---:|---|
| `0x0000` | 32 | Embedded name, NUL terminated; sometimes differs from the filename |
| `0x0024` | 4 | Header revision, unsigned integer |
| `0x0028` | 4 | Declared file length |
| `0x002C` | 4 | Internal block stride, 3,200 |
| `0x0040` | 32 | `SUPER6` signature |
| `0x0060` | 19,200 | Six blocks of 3,200 bytes, each beginning `SUPER6 PATCH` |
| `0x4B60` | 544 | Shared state region; only a few fields mapped |
| `0x4D80` | 8,192 | Stored DDS 1 cycle: 4,096 signed 16-bit samples |
| `0x6D80` | 8,192 | Stored LFO 1 cycle: 4,096 signed 16-bit samples |
| `0x8D80` | 192 | Revisions 6–8. Each four-byte entry corresponds to a direct destination. The second word can hold a [signed mod wheel amount](RESEARCH.md#additional-modulation-amounts) |

Internal block headers occur at 96, 3,296, 6,496, 9,696, 12,896 and 16,096. Internal revision values can differ from the top-level revision. Blocks contain differing state: their semantics and transformations are unresolved. The reader does not assume all six copies agree. Checksums, if present, are not understood or validated. Original bytes are preserved without rewriting any field.

## Stored waveforms

The app and CLI use [`readPatch`](../src/library.ts) to compare the SHA-256 of each complete 8,192-byte cycle with the [waveform list](../src/waves.ts). The `dds1.wave` and `lfo1.wave` parameters report the selector in `value` and the sample match in `storedWave`. A blank cycle reads `Blank`. An unmatched cycle gives `null`. The synchronous `parsePatch` returns the samples without running the hash check. A file can retain a different cycle when Noise or HF is selected.

## Continuous values

These fields match the three detailed references using `uint16LE / 32767 × 10`. The 60 readings agree within 0.06 on that relative scale. The references helped select the offsets, so this is not independent validation. LFO phase is explicitly described as nonlinear by the reference author.

| Parameter | Offset |
|---|---|
| Mixer balance | `0x0910` |
| ENV 1 → pitch | `0x0904` |
| PWM amount | `0x0906` |
| Filter resonance | `0x00E0` |
| Filter envelope amount | `0x0918` |
| Filter LFO 1 amount | `0x00F8` |
| ENV 1 attack / decay | `0x091C` / `0x091E` |
| ENV 1 sustain / release | `0x0112` / `0x090C` |
| ENV 2 attack / decay | `0x0920` / `0x0922` |
| ENV 2 sustain / release | `0x00F4` / `0x090E` |
| LFO 1 rate / L–R phase | `0x0924` / `0x0120` |
| Delay time / level | `0x0926` / `0x0928` |
| Portamento / DDS bend | `0x091A` / `0x0900` |

The remaining levels use the same relative scale with field-specific maxima. A value above its maximum produces a warning and stays unknown.

| Parameter | Offset | Maximum | Evidence |
|---|---|---:|---|
| Cutoff | `0x916` | 22937 | Slider before keytracking. [Voice readings](#cutoff-by-voice) have separate offsets |
| Arp tempo | `0x4B96` | 19199 | Estimate BPM as `raw / 64` if `0x4C96` agrees and the result is 30–300 |
| PW / detune | `0x92C` | 32767 | Pulse width at `0xEA` and two Super spread words support two older estimates |
| Cross mod | `0x134` | 32767 | Fixed destination B, pedal and bend coefficients |
| Filter DDS 2 | `0x13C` | 32767 | Reference route and three coefficient rows |
| LFO 1 → pitch | `0x90A` | 32767 | Cubic response at `0xE8`. Velocity can change the voice snapshot at `0x4E8` |
| ENV 1 attack hold | `0x116` | 32767 | Five documented nonzero examples and matching modulation coefficients for the `0xC50` row |
| VCA level | `0x912` | 32767 | Voice mode, drive and HPF tracking explain both gain words in all 275 files above revision 2 |
| VCA LFO 1 | `0x108` | 12287 | Editor maximum and two coefficient rows |
| Delay feedback | `0x92A` | 32767 | Only normalized when equal to `0x4B84`. If the first is zero and both shared words agree, the panel estimates from `0x4B84` and `0x4C84` |
| X-Fade split point | `0x4B94` | 32767 | MIX controls the split only in DDS 2 X-Fade mode |
| HPF fixed cutoff | `0x930` | 32767 | Revision 4 onward, active only in Fix. Earlier Fix files expose the raw coefficient at `0x538` when both channels agree and are nonzero |
| LFO 1 and 2 delays | `0x11C`, `0x126` | 32767 | Relative levels, independently identified by modulation rows `0x9F0` and `0xC70` |
| LFO 2 rate | `0x124` | 20479 | Revision 7 onward. Earlier files show the raw word and approximate travel |
| LFO 2 pitch depth | `0x902` | 32767 | Cubic response at `0x5C0` and `0x5C2` gated by `0x8E7` and the DDS destination |
| LFO 2 VCF depth | `0x932` | ±32767 | Signed from revision 4, gated by `0x8C5`. Earlier files show the unsigned coefficient at `0x5C4` and estimate depth only for matching, nonzero, in-range channels at `0x5C4` and `0x5D4` |
| LFO 2 VCA depth | `0x934` | ±32767 | Signed from revision 6, gated by `0x8CB`. Compare both channels at `0x5C6` and `0x5D6` |
| Drift | `0x92E` | 32767 | Compare its cubic response with `0x106`. A disagreement leaves the panel reading visible with unknown confidence |

DDS 2 tune (`0x914`) is unsigned. The filter bend coefficient (`0x3C4`) is signed. Both stay raw. Signed levels scale to −10 through +10, with −32768 displayed at the lower limit. In DDS 2 ranges 1–5, tune also shows the estimated change from this revision’s midpoint for inputs up to 32767. Pitch range, LFO 1 rate, L/R phase, cross modulation and delay time can depend on other settings. The [cross-checks](RESEARCH.md#cross-checks) explain the [schema's](../src/schema.ts) position estimates, including three squared responses. An estimate never replaces a stored number.

The [reader](../src/patch.ts) compares panel readings with their [stored counterparts](RESEARCH.md#conflicting-words). ENV 2 attack uses `0xEE`, DDS bend uses `0x3C0` and `0x3C2`, LFO 2 pitch uses `0x5C0` and `0x5C2`, synced LFO 1 rate uses `0x11A`, and synced delay uses `0x4B82`. Delay level uses the matching markers at `0x4B9C` and `0x4C9C`. Zero means adjusted for time and feedback, 32767 means direct. Conflicts keep the panel input and show the differing value. Physical units, positions and recall behavior remain unverified.

## Enumerations

These are byte reads. Only the labels below are interpreted; other codes stay unknown.

| Parameter | Offset | Codes |
|---|---|---|
| DDS 1 wave selector | `0x08C0` | 1–16=panel slots 1–8 and A–H, 17=Sine, 18=Saw, 19=Square, 20=Triangle, 21=Noise, 33/35/36/39/40/41/46/47=Wave 17/19/20/23/24/25/30/31 |
| DDS 1 Super mode | `0x08C1` | 0=Off, 1=Half, 2=On |
| DDS 1 range | `0x08CC` | 0=64′, 1=32′, 2=16′, 3=8′, 4=4′, 5=2′ |
| DDS 2 range | `0x08CD` | 0=LFO, 1=32′, 2=16′, 3=8′, 4=4′, 5=2′ |
| DDS 2 wave | `0x08C6` | 0=Sine, 1=Saw, 2=Square, 3=Triangle, 4=Noise, 5=Pulse |
| DDS 2 mode | `0x08C7` | 0=Normal, 1=X-Fade, 2=Sync. Range 0 changes 1 to Sub osc and 2 to Audio in |
| ENV 1 mode | `0x08E1` | 0=Normal, 1=Inverted, 2=Loop |
| Envelope keytrack | `0x08E2` | 0=Off, 1=Half, 2=On |
| Filter drive | `0x8DB` | 0=Off, 1=1, 2=2 |
| VCA dynamics | `0x8DF` | 0=Off, 1=Half, 2=On |
| VCA source | `0x8E0` | 0=ENV 2, 1=Gate, 2=Gate + release |
| Filter keytracking | `0x8DE` | 0=Off, 1=Half, 2=On |
| LFO 1 waveform | `0x8F5` | 0=Triangle, 1=Square, 2=Random, 3=Saw, 4=HF, 5=HF TRK. Require normal and tracking flags at `0x8C8–9` to agree |
| LFO 2 DDS enabled | `0x8E7` | 0=Off, 1=On |
| LFO 2 VCF enabled | `0x8C5` | 0=Off, 1=On from revision 4 |
| LFO 2 VCA enabled | `0x8CB` | 0=Off, 1=On from revision 6 |
| Chorus | `0x4B62` | 0=Off, 1=I, 2=II, 3=I + II |
| Voice assignment | `0x08F8` | 0=Poly 1, 1=Solo, 2=Legato, 3=Unison, 4=Poly 2 |
| Binaural | `0x4B60` | 0=Off, 1=On |
| Unison size | `0x4B61` | 0=3 voices, 1=6 voices, 2=Octave, 3=Octave + fifth, 4=Major chord |
| Octave | `0x08E3` | 0–4=−2 to +2 |
| Clock sync | `0x08E8` | 0=Off, 1=On. Read first block only |
| Arp range | `0x08EA` | 0, 12, 24, 36=1 to 4 octaves |
| Arp mode | `0x08EC` | 0=Up, 1=Down, 2=Up + down, 3=Random, 4=Sequence |
| Arpeggiator | `0x08ED` | 0=Off, 1=On |

The remaining selectors combine **two bytes in file order**. For example, `00 01` gives raw 256. Unknown combinations have no selected position.

| Setting | First byte at | `00 00` | `01 00` | `00 01` | `01 01` |
|---|---|---|---|---|---|
| HPF | `0x8FA` | Off | Fix | Track | — |
| DDS modulator destination | `0x8D6` | — | DDS 1 | DDS 2 | Both |
| PWM / SWM source | `0x8D8` | — | LFO 1 | ENV 1 | Both |
| Filter envelope source | `0x8DC` | — | ENV 1 | ENV 2 | Both |
| Bend destination | `0x8FC` | Both | DDS 2 | DDS 1 | — |
| LFO 1 mode, revision 8, ordinary waves | `0x8D2` | — | — | Once | — |
| LFO 2 DDS destination | `0x8FE` | Both | DDS 2 | DDS 1 | — |
| LFO 2 trigger | `0x8F2` | Always on | Triggered | Always on | Triggered |

[Tom Tom](https://forum.udo-audio.com/t/super-6-percussion-toms/3556) identifies Once on Random. Require an ordinary waveform (0–3), matching flags at `0x8C8–9` and a clear noise flag at `0x8C4`. The same mode bytes in HF or HF TRK select a routing instead.

LFO 2 trigger also requires the byte at `0x8F4` to be the inverse of the first flag. The middle byte is preserved for comparisons. It may distinguish MW from MW + AT.

The three detailed references agree on all 36 enumeration readings. Additional labels use the factory overview, embedded cycles and switch order in the [UDO manual](https://files.kraftmusic.com/media/ownersmanual/UDO_Audio_Super_6_Owners_Manual_v14.pdf). The MIDI CC numbers and values are separate from file offsets and codes. Excluding its two highlighted edited cells leaves 62 patches: arpeggiator agrees on 62/62, voice assignment and binaural on 60/62 each, and chorus on 55/62. Older factory revisions or errors in that decoder could explain discrepancies; the cause is not established. `scripts/infer.py` contains the overview transcription and candidate-offset comparison. The [broader corpus research](RESEARCH.md) records the two DDS 1 mappings and remaining hypotheses.

## Cutoff by voice

On header revision 8, `filter.cutoff.snapshot` contains the inferred base and six saved left/right pairs. Each pair reads signed words at `0x4C4` and `0x4D4` plus the voice index times 3,200. The [model](../src/cutoff.ts) subtracts 0, 3277 or 9830 for Off, Half or On and rounds down to a multiple of four. It then adds `floor((drift × D + 64 × velocity × V + 64 × pedal × P) / 8192)`. The left coefficients D, V and P are at `0x1C4`, `0x144` and `0x244`. Add 16 for the right channel.

Each channel retains its saved `raw` word. The `predicted` pair gives inclusive lower and upper bounds. Equal bounds indicate a single prediction and `null` means insufficient evidence. The [checks](VALIDATION.md#additional-patch-checks) use LFO rates and delays, oscillator pitches, amplifier and envelope levels and independent pedal destinations. The model assumes no additional controller contribution. The slider position and parameter comparisons use the panel input only.

## Modulation

The [reader](../src/desktop.ts) keeps the signed amount and its offset. The `coefficient` is the shared effects word or the common value across all six voices and both channels where paired. Disagreeing copies give `null`. A zero coefficient can result from a nonzero input.

| `match` | Evidence |
|---|---|
| `assignment` | The converted amount agrees with the stored coefficient |
| `panel` | A dedicated pitch or filter control explains the coefficient |
| `other` | The other amount for this route agrees at `otherOffset` |
| `unknown` | No supported match |

For [LFO 1 pitch modulation](RESEARCH.md#additional-modulation-amounts), the signed ENV 1 and velocity amounts at `0xA14` and `0xA16` must match their respective coefficients at `0x6E8` and `0x168` after an arithmetic right shift by one. The reader checks all six voices. A matching coefficient cannot establish recall priority or whether the route was active.

## Unresolved

Revision 8 stores possible ENV 1 and ENV 2 decay holds at `0x110` and `0xF2`. Swing at `0x8EB`, Arp Hold at `0x8EE` and linked sequence at `0x8F9` are possible single-byte settings. LFO 1 Free, Reset, HF routing and earlier mode readings remain tentative. These readings have no assigned panel position. See the [inventory](COVERAGE.md) for the other gaps.

Exact physical scales and the meaning of some per-voice differences remain open.
