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

The [reader](../src/patch.ts) compares panel readings with their [stored counterparts](RESEARCH.md#conflicting-words). ENV 2 attack uses `0xEE`, DDS bend uses `0x3C0` and `0x3C2`, LFO 2 pitch uses `0x5C0` and `0x5C2`, [LFO 1 rate](RESEARCH.md#checks-across-305-patches) uses `0x11A`, and delay time uses `0x4B82`. With sync off, the expected delay word is `min(32767, round(32768 × 100^((raw >> 5)/1023 − 1)))`. Delay level uses the matching markers at `0x4B9C` and `0x4C9C`. Zero means adjusted for time and feedback, 32767 means direct. Conflicts keep the panel input and show the differing value. Physical units, positions and recall behavior remain unverified.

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

The three detailed references agree on all 36 enumeration readings. Additional labels use the factory overview, embedded cycles and switch order in the [UDO manual](https://files.kraftmusic.com/media/ownersmanual/UDO_Audio_Super_6_Owners_Manual_v14.pdf). The MIDI CC numbers and values are separate from file offsets and codes. The [transcription](../scripts/infer.py) excludes the two edited cells. All four switches agree in each of the other 62 patches. See the [full chart comparison](VALIDATION.md#results).

## Saved voice values

Select a supported parameter in the list or inspect its JSON `snapshot`. The [reader](../src/voices.ts) reports the six saved values separately from the control. The panel and parameter comparisons use the original settings. For voice index 0–5 add 3,200 bytes per index to these signed 16-bit offsets.

| Parameter | Left / right or shared offset |
|---|---|
| Unison notes, only in Unison | `0x4CE` / `0x4DE` |
| DDS 1 range (pitch) | `0x4C0` / `0x4D0` |
| Super mode | `0x4E6` |
| PW / Detune | `0x4CA` / `0x4DA` for spread |
| Portamento | `0x532` |
| Mixer balance | `0x53E` from revision 7 |
| DDS 2 tune | `0x4C2` / `0x4D2` |
| Cross modulation | `0x534`, with the earlier level at `0x134` |
| Drive (DDS 1 / DDS 2 gains, not stereo) | `0x4E2` / `0x4E4` |
| Amplifier level | `0x4C6` / `0x4D6` |
| LFO 1 pitch amount | `0x4E8` |
| VCF cutoff | `0x4C4` / `0x4D4` |
| Filter envelope amount | `0x6C4` / `0x6D4` for signed depth |
| Resonance, LFO 1 and DDS 2 filter amounts | `0x4E0`, `0x4F8`, `0x53C` |
| LFO 1 amplifier amount | `0x508` |
| HPF mode | `0x538` / `0x53A` for cutoff, `0x838` / `0x83A` for keytracking |
| ENV 1 attack, decay, sustain, release and attack hold | `0x50C`, `0x50E`, `0x512`, `0x514`, `0x516` |
| ENV 2 attack, decay, sustain and release | `0x4EE`, `0x4F0`, `0x4F4`, `0x4F6` |
| LFO 1 and LFO 2 delay | `0x51C`, `0x526` |
| LFO 1 and LFO 2 rate | `0x51A`, `0x524` |
| LFO 2 trigger | `0x522`, with the earlier level at `0x122` |

Each voice supplies `left` and `right`, `dds1` and `dds2` for Drive, or one `shared` reading. All retain the saved `raw` value. Cross modulation and LFO 2 trigger also report `earlier`. Levels, pitch, cutoff and time use internal units. Equal endpoints in `predicted` mean one prediction. Otherwise they bound an interval. A null prediction means insufficient evidence or a reading marked `reference` that supplies another check. The cutoff snapshot lists `blankNotes` by voice number (1–6) when both `0x4CE` and `0x4DE` are zero. An HPF keytrack reading requires agreement across all twelve copies. An unexpected coefficient leaves the switch unchanged.

### Unison and DDS 1

In Unison the first left note is an input, not a hit. The [reader](../src/voices.ts) uses the selected intervals and the nearest note index to predict the other eleven words. For index `n` including the interval and zero-based voice `i`, revisions 4–7 use center `floor((512n + 16639)/3)` and offsets `±(7(i + 1) >> max(0, floor((n + 8)/24)))`. Before revision 4 the center is `floor((512n + 16640)/3) + bias`, with bias 0 or −3 from the reference. The signs alternate, starting negative on the left. Magnitudes `8i` and `9i` shift right by `max(0, floor((n − bias + 8)/16))`. An inconsistent reference, the three-voice setting or revision 8 leaves the notes unchecked.

DDS 1 uses an independent drift estimate from envelope attacks and LFO delays. Subtract `floor(drift × depth / 8192)` from the first populated left pitch to get a common origin. Before revision 4 with no bend route the origin is `2048 × range` instead. When drift is active the largest absolute right depth selects one right pitch as input; the remaining voices use all feasible integer drift values. Blank notes, unsupported routes and simultaneous legacy bend and drift can prevent a check. Cross modulation adds the drift term to its own earlier level only without other routes.

For an active, nonzero Super spread in revisions 4–6, the enabled LFO and ENV copies at `0x54A` / `0x55A` and `0x6CA` / `0x6DA` can distinguish two scales. For PWM amount `a` at `0x906`, `a` indicates full scale and `floor(131a / 32768) × 256` indicates a spread shifted right eight bits. All active copies must agree. If the scales are indistinguishable or inactive the reader uses the first earlier spread as a clue. A conflict between informative copies leaves the check open.

### Oscillator and amplifier gains

The [mixer model](../src/mixer.ts) starts with DDS gains 26870 / 23265. Drive 1 adds `floor(13107 × clamp(resonance, 0, 16384) / 65536)` to each, using **voice 1’s final resonance** for every voice. Drive 2 uses 32767 / 29491 instead. Before revision 7 the balance taper is part of each gain. In pitched X-Fade mode its input is `16384 + floor(4096 × note / 3) − 2 × split`. Mono modes need an unambiguous note from envelope tracking. Revision 7 onward stores a separate balance result.

The amplifier adds `floor(13107 × level / 32768)` to a voice-mode base, adds 655 for HPF Track and subtracts 3604 for Drive 2. Before revision 4 it subtracts another 983 for the −3 note grid unless HPF Track is active. Active legacy Dynamics and conflicting note grids remain unchecked. Neither gain code is a measured level in dB.

### DDS 2 pitch by voice

In revisions 6–8, for pitched ranges, subtract 16384 from the unsigned tune word **before** interpreting the difference as a signed 16-bit value. Multiply by 21/200 in revision 6 or 729/10000 in revisions 7–8 and round down. For example, 34123 gives a positive difference of 17739, while 58967 wraps to −22953. The LFO range uses the unsigned word directly. This calculation does not change the raw panel value or extend the displayed interval estimate beyond 32767.

Before revision 6, an independent check is possible for matching active pitch routes. With other controls isolated and the same drift effect, add `2048 × (range2 − range1) + 6827 + floor((tune − 16384) × 21 / 200)` to the **same side's** unsaturated DDS 1 result. The common shift cancels without identifying the controller. Different drift depths require independently inferred zero left drift. On the right also require zero drift from the envelope/delay observations, zero amounts at `0x106` and `0x506` in all records, and agreement between the two DDS 1 results in every record. The panel drift slider alone is insufficient.

One more pre-6 case uses the other five voices when DDS 1 has no bend route. Require the stereo zero-drift evidence above, no competing high-pass bend, and no velocity, pedal, pressure or wheel contributions. At each destination lanes 6 and 7 must have equal positive coefficients. If all ten unsaturated low-pass words differ from the panel cutoff base by the same `−1` or `0`, a shared input times a smaller or equal positive DDS 2 coefficient must round down to that same difference: scaling toward zero preserves `[-1,0)` and `[0,1)`. Add the difference to `2048 × range2 + 6827 + floor((tune − 16384) × 21 / 200)`. Neither the held stereo cutoff nor the stored DDS 2 base or output supplies this estimate. This implication is one-way and does not identify a controller or measure an audible pitch change.

If neither pre-6 check applies, retain the earlier DDS 2 base calculation.

### Cutoff by voice

With Dynamics off, a velocity inferred from the left LFO or cutoff can supply the right channel only when Binaural is on and the two saved note words agree. A left cutoff used this way is a reference, not a prediction. Different notes can carry different gains even in Binaural. With Dynamics active, each side uses its own evidence.

Subtract 0, 3277 or 9830 from the slider for Off, Half or On. Revision 8 rounds this base down to a multiple of four. For the left cutoff, add the sum of the velocity, drift, pedal, pressure and bend contributions divided by 8192 and rounded down. Their coefficients are at `0x144`, `0x1C4`, `0x244`, `0x2C4` and `0x3C4`. Add 16 for the right channel.

For HPF Track before revision 8, the reader uses `16384 + floor(base / 2)` plus a bend contribution constrained by the left low-pass readings. An unknown drift does not affect a source with zero drift depth. A nonzero depth still requires an independent drift estimate. The high-pass result itself is not an input to this check.

The [checks](VALIDATION.md#saved-voice-checks) infer source levels from other destinations, assuming neutral wheel, pressure and bend where no movement is established. A prediction describes a stored result. It cannot establish playback or recall behavior.

### Filter envelope by voice

Keep the panel amount at `0x918` separate from the signed coefficient. With Dynamics (`0x8DF`) off, predict the panel amount directly. With Half or On, define `adjust(v, scale) = floor((256 × v − 32767) × scale / 32768)`. Find a seven-bit index `v` matching `32768 + adjust(v, G)` exactly at `0x4CC` (left) or `0x4DC` (right). For Half / On, `G` is 16384 / 24576 in revisions 4–6 and 19661 / 27853 in 7–8. Add `adjust(v, 6554)` for Half or `adjust(v, 16384)` for On to the panel amount. Do not clamp negative depths.

Active Dynamics before revision 4, off-grid gains, invalid switches and negative panel amounts leave the affected prediction null. Neither the depth itself nor its HPF and ENV 1 counterparts supply the index for this check.

## Shared delay values

Delay level, time and feedback each have one `effect`, separate from the six voices. For base offset `b` at `0x4B80`, `0x4B82` or `0x4B84`, `earlier` is the word at `b` and `raw` is the final word at `b + 256`. The panel-to-base check is separate. A correct change can follow a base that disagrees with the panel.

The predicted final word adds `floor((64 × velocity × v + drift × d + pressure × p) / 8192)` to the stored base. The signed coefficients `v`, `d` and `p` are at `b + 32`, `b + 64` and `b + 128`. The reader uses voice 1 for velocity and pressure, and attack and LFO delay observations for drift. It reports one number only if all supported inputs give the same in-range answer. Other routes or unresolved inputs give `predicted: null`. These are saved counts, not milliseconds.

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
