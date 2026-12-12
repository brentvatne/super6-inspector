# Super 6 patch format evidence

The local library covers 151 distinct files. Header revisions 2, 3, 4 and 5 use 36,224 bytes. Revisions 7 and 8 use 36,416. The reader requires the observed revision and length pair, declared length, stride, signature and six internal block headers. Parameter names and conversions are inferred. Hardware validation is still open.

## Sources

The primary evidence is MOOGelPackung's [patch decoding thread](https://forum.udo-audio.com/t/patch-file-decoding/451): screenshots of E2 Sporty Bass, C3 Starburst Keys and G3 Crickets, plus a factory overview. No decoder source was provided there. The detailed screenshots correspond to `e1/p2_Sporty_Bass_MJ.s6`, `c1/p3_Starburst_Keys_DZ.s6` and `g1/p3_Crickets_BC.s6` in this corpus.

- [Sporty Bass readout](https://europe1.discourse-cdn.com/flex017/uploads/udo_audio/original/1X/4642fec2eabc21f534f114f31be4351630a96e3e.png)
- [Starburst Keys readout](https://europe1.discourse-cdn.com/flex017/uploads/udo_audio/original/1X/53b93dc4092d8947328f3007b3e42a14cf4ef197.png)
- [Crickets readout](https://europe1.discourse-cdn.com/flex017/uploads/udo_audio/original/1X/e5e835439d4ea899c1376d454f4855143b900ecc.gif)
- [Factory overview](https://europe1.discourse-cdn.com/flex017/uploads/udo_audio/original/1X/0284b270c323c91b446678d040537fe2149c643a.png)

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
| `0x8D80` | 192 | Uninterpreted extension in revisions 7 and 8 |

Internal block headers occur at 96, 3,296, 6,496, 9,696, 12,896 and 16,096. Internal revision values can differ from the top-level revision. Blocks contain differing state: their semantics and transformations are unresolved. The reader does not assume all six copies agree. Checksums, if present, are not understood or validated. Original bytes are preserved without rewriting any field.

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
| Cutoff | `0x916` | 22937 | INIT, editor manual and three readouts |
| Arp tempo | `0x4B96` | 19199 | Observed maximum, one count above the editor manual. All three readouts agree within 0.05 |
| PW / detune | `0x92C` | 32767 | Half-range pulse width and Super spread cross-checks |
| Cross mod | `0x134` | 32767 | Fixed destination B, pedal and bend coefficients |
| Filter DDS 2 | `0x13C` | 32767 | Reference route and three coefficient rows |
| VCA level | `0x912` | 32767 | Inferred from the gain baseline, with 13 exceptions in 151 files. See [cross-checks](RESEARCH.md#cross-checks) |
| VCA LFO 1 | `0x108` | 12287 | Editor maximum and two coefficient rows |
| Delay feedback | `0x92A` | 32767 | Only interpreted when equal to `0x4B84` |

DDS 2 tune (`0x914`) and LFO 2 rate (`0x124`) report unsigned 16-bit values without normalization. See [cross-checks](RESEARCH.md#cross-checks) for the supporting data.

The conversion is neither a time/frequency calibration nor proof of a linear panel-control position.

## Enumerations

These are byte reads. Only the labels below are interpreted; other codes stay unknown.

| Parameter | Offset | Codes |
|---|---|---|
| DDS 1 wave selector | `0x08C0` | 1–16=panel slots 1–8 and A–H, 17=Sine, 18=Saw, 19=Square, 20=Triangle |
| DDS 1 Super mode | `0x08C1` | 0=Off, 1=Half, 2=On |
| DDS 1 range | `0x08CC` | 0=64′, 1=32′, 2=16′, 3=8′, 4=4′, 5=2′ |
| DDS 2 range | `0x08CD` | 0=LFO, 1=32′, 2=16′, 3=8′, 4=4′, 5=2′ |
| DDS 2 wave | `0x08C6` | 0=Sine, 1=Saw, 2=Square, 3=Triangle, 4=Noise, 5=Pulse |
| ENV 1 mode | `0x08E1` | 0=Normal, 1=Inverted, 2=Loop |
| Filter drive | `0x8DB` | 0=Off, 1=1, 2=2 |
| VCA dynamics | `0x8DF` | 0=Off, 1=Half, 2=On |
| Filter keytracking | `0x8DE` | 0=Off, 1=Half, 2=On |
| LFO 1 waveform | `0x8F5` | 0=Triangle, 1=Square, 2=Random, 3=Saw, 4=HF, 5=HF TRK |
| Chorus | `0x4B62` | 0=Off, 1=I, 2=II, 3=I + II |
| Voice assignment | `0x08F8` | 0=Poly 1, 1=Solo, 2=Legato, 3=Unison, 4=Poly 2 |
| Binaural | `0x4B60` | 0=Off, 1=On |
| Arpeggiator | `0x08ED` | 0=Off, 1=On |

The three detailed references agree on all 36 enumeration readings. Additional labels use the factory overview, embedded cycles and switch order in the [UDO manual](https://files.kraftmusic.com/media/ownersmanual/UDO_Audio_Super_6_Owners_Manual_v14.pdf). The MIDI CC numbers and values are separate from file offsets and codes. Excluding its two highlighted edited cells leaves 62 patches: arpeggiator agrees on 62/62, voice assignment and binaural on 60/62 each, and chorus on 55/62. Older factory revisions or errors in that decoder could explain discrepancies; the cause is not established. `scripts/infer.py` contains the overview transcription and candidate-offset comparison. The [broader corpus research](RESEARCH.md) records the two DDS 1 mappings and remaining hypotheses.

## Unresolved

High-pass mode remains unmapped. ENV 1 hold (`0x116`) and LFO 1 delay (`0x11C`) expose candidate words only. Neither drives a panel position. Both carry unknown confidence in exports. Unknown codes and conflicting delay feedback words also remain unresolved. The registry covers a subset of panel controls.

The reader shows nonzero [saved modulation amounts](RESEARCH.md#saved-modulation-amounts) for recognized rows. Active routing, exact physical scales and the meaning of all six internal blocks remain open. Independent control-by-control saves or the vendor format would help distinguish the remaining hypotheses.
