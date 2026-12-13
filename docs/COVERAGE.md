# Which Super 6 Desktop settings can the inspector read?

The [reader](../src/schema.ts) tracks **72 fields**. It infers 29 selectors and 35 relative levels. Four more fields expose raw numbers and four have tentative names or codes. Several controls have no identified field. No setting has been checked against a controlled hardware save.

Across [160 distinct files](VALIDATION.md), **10,046 of 11,520 readings (87.2%)** give a label or relative level without a detected conflict. This measures coverage of the tracked fields. It counts a partial label such as **Triggered** once even though two trigger modes remain possible. The other readings are 501 raw numbers, 640 tentative readings, 181 conflicts, 151 unavailable fields and one unknown selector code.

## Reading the results

- A level is a stored value scaled to 0–10. It may be inactive. The panel uses that fraction unless a separate estimate is available. Time, frequency, depth, pitch and physical positions remain uncalibrated. When the panel and the saved voice disagree, the reader reports both. Which value the instrument uses on recall is unknown.
- An ≈ marks travel estimated from a response curve, tentative field, raw word or conflicting copies. In [JSON](../src/patch.ts), `kind` distinguishes levels, switches, raw readings and candidates. `estimatedPosition` is optional and ranges from 0 to 1. Unknown values never default to zero.
- The [byte map](FORMAT.md) gives exact offsets. The [cross-checks](RESEARCH.md#cross-checks) explain the evidence and its limits. File revision and installed firmware are independent. The INIT files supplied with 1.6 and 0.52 are byte-identical.

## Control inventory

The middle column lists inferred readings, including settings that apply only in a particular mode. The last column includes incomplete readings and controls with no established offset.

| Section | Inferred | Remaining uncertainty |
|---|---|---|
| DDS 1 | Range, Super, PW / detune, classic shapes 17–20, Noise (21), wave slots 1–16 and 25, 30, 31 | One older PW / detune setting conflicts with the pulse width base. Noise can retain a previous cycle. No local 2′ or slot 13 example. Only one example for each mapped second-bank slot. Slot contents can change. |
| DDS 2 | Range, shape, Normal, X-Fade, Sync, Sub osc, Audio in, estimated semitones from the layout's midpoint in pitched ranges | Tune stays raw in LFO range and above 32767 (Dark Horizon). Physical knob travel and the audible unison point are unverified. One Audio in example. |
| Mixer | Balance and X-Fade split point | The active control depends on DDS 2 range and mode. Some stored balance words vary by voice. The exact split key is unknown. |
| DDS modulator | Pitch destination, LFO 1 and ENV 1 pitch amounts, PWM / SWM source and amount, cross modulation | [Layered Space](RESEARCH.md#documented-forum-patches) corroborates LFO 1 pitch depth. The interval scale is uncalibrated. |
| VCF | Low-pass cutoff, resonance, drive, keytrack, envelope source and amount, LFO 1 and DDS 2 amounts, HPF Off / Fix / Track, fixed cutoff | The fixed cutoff applies only in Fix mode. Three older Fix saves expose a coefficient only. The other 22 contain ten distinct settings. |
| VCA | Source, level, dynamics, LFO 1 amount | Only one Gate example and three Gate + release examples. Revision 2 uses a different gain calculation. |
| Envelopes | Both ADSRs, ENV 1 attack hold, mode and keytrack | ENV 2 attack conflicts with its voice base in 11 files. The ENV 2 keytrack setting is unresolved. Neither decay hold is confirmed. The plots omit holds. |
| LFO 1 | Waveform / HF, rate and sync division, Random at maximum rate, L/R phase | Pan spread remains unknown with binaural off. Glass Arp's rate conflicts with its sync division. Mode flags at `0x8D2–3` and delay at `0x11C` are tentative. Clave disagrees with the inferred HF switch order. A copied DDS cycle can remain in the file when inactive. |
| LFO 2 | Always on vs triggered, DDS destination, pitch depth and filter depth | MW vs MW + AT, VCF and VCA lights and most direct wheel assignments remain open. Rate and revision 8 VCA depth are raw. Seven DDS depths conflict with their coefficients. Delay at `0x126` is tentative. See below. |
| Delay and chorus | Level, time, sync division, feedback when copies agree, chorus mode | Feedback conflicts in 46 files. Glass Arp's stored time disagrees with its sync division. SuperBooth Maj3rd Arp's internal level differs from the adjusted panel setting. Delay Freeze is a live control. |
| Voice and performance | Voice assignment, binaural, unison stack, octave, glide, pitch bend depth and destination, drift when consistent | Filter bend is a raw coefficient. Drift conflicts in 107 files. Six files store zero bend coefficients despite a nonzero input. No active three-voice unison or +2 octave example. Pitch bend and LFO 2 select the same oscillators in all files. |
| Arpeggiator and sequencer | On, sync, octave range, playback mode, relative tempo | Swing at `0x8EB` has only two observed byte values. Hold, linked sequence number and clock source remain open. Sequence steps live in separate `.qs6` files. |

### LFO 2 and HPF

- **LFO 2 trigger** uses the first block. The outer flags at `0x8F2` and `0x8F4` distinguish 66 always-on and 94 triggered saves. The middle flag can have either value in both groups. [INIT and Double Arp](RESEARCH.md#lfos-and-time) suggest that raw 257 means MW + AT. There is no confirmed MW-only example, so the AT indicator remains unknown when triggered.
- **LFO 2 filter depth** is at `0x932` in revisions 4 and later. The [two conversions](RESEARCH.md#lfos-and-time) explain all 154 input and coefficient pairs. The six earlier files show the raw coefficient at `0x5C4`. Only two support a depth estimate.
- **LFO 2 VCA depth** uses a signed word at `0x934` in revision 8. [Two files](RESEARCH.md#documented-forum-patches) have negative depths and ten have zero. Earlier revisions have no confirmed input. A stored amount cannot establish either [button state](https://files.kraftmusic.com/media/ownersmanual/UDO_Audio_Super_6_Owners_Manual_v14.pdf#page=80).
- **HPF** uses two adjacent flags at `0x8FA`. The files contain 127 Off, 25 Fix and eight Track selections. All 48 Track records follow the low-pass envelope and keytrack coefficients on both channels. The fixed cutoff word at `0x930` predicts the internal cutoff in all 22 newer Fix saves. No cutoff in Hz is inferred.

### Modulation, performance and global state

The [modulation reader](../src/desktop.ts) finds 425 nonzero amounts in the first block and one wheel-to-mix amount in the extension. Of these, 425 have a panel target. Cowbell’s possible VCA level assignment remains tentative. Pressure Waves, Xtal Sphere and Hammered Strings each store two competing amounts for one route. An empty table cannot rule out modulation.

For source 8 the reader checks the [saved coefficients](RESEARCH.md#documented-forum-patches) for keyboard right bend or Desktop note number. It leaves the source unnamed when the evidence is ambiguous. Other gaps include direct rows for LFO 1 delay, DDS LFO 1 amount and portamento in the [manual’s destination list](https://files.kraftmusic.com/media/ownersmanual/UDO_Audio_Super_6_Owners_Manual_v14.pdf#page=90).

Master volume moves from zero to 0 dB when the first patch loads and stays there as a visual reference. Master volume, Mod Amount's current encoder position, record and transport state, pressed keys, pedal state and performance gestures have no reliable saved panel reading. The inspector keeps manual setup, patch selection and global settings separate. It does not reconstruct global tune or transpose, calibration, external clock options, MIDI channel, TX/RX, Local, MPE or hardware configuration from a patch.

## Follow-up checks for ambiguous results

Start with five saves, one per swing setting. Include both sets of LFO modes, all four LFO 2 VCF/VCA button combinations at constant depth, both decay holds and both LFO delays. Record which DDS lights are on. Use the checks below only for questions the combined saves leave open. To isolate one setting, return to the same starting sound before each change. Use backed-up slots and label each file with the actual setting.

1. Set LFO 2 DDS, VCF and VCA to nonzero depths. Save MW, MW + AT and always on. Toggle VCF and VCA separately at unchanged depth. Then change each depth independently.
2. Save LFO 1 Free, Once and Reset with the same triangle, then the three positions in HF. Copy a known alternate wave and switch back. Move LFO 1 and LFO 2 delay separately from zero to halfway and maximum.
3. Move the two decay holds separately. Record the five swing settings, Hold on and off, and two different linked sequence slots.
4. For feedback and drift, compare an untouched older patch against a save immediately after recall. Save again after explicitly setting zero and then a nonzero amount. A reload and listening check can distinguish a stored default from the sound the instrument actually recalls.
5. Record unison with three voices and two known second-bank slots. Repeat HPF Fix at minimum and maximum, then Track without moving cutoff.

Run `bun analyze --compare changed.s6 baseline.s6` to compare interpreted settings and count all byte differences. Use `bun analyze changed.s6` for offsets, underlying values, stored modulation and both cycles. Neither command writes to the synth.
