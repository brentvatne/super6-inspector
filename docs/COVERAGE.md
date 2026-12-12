# Which Super 6 Desktop settings can the inspector read?

The [reader](../src/schema.ts) tracks **71 fields**. It infers 29 selectors and 33 relative levels. Three more fields expose only raw values, and six have tentative names or codes. Several controls have no identified field. These counts describe the reader, not the total number of controls on the instrument. No setting has been checked against a controlled hardware save.

Across [151 distinct files](VALIDATION.md), the reader returns 9,192 labels or relative levels in 10,721 field readings (85.7%). The rest are 459 raw readings, 906 candidates and 164 missing, unrecognized or conflicting readings. This measures coverage, not accuracy. A partial label such as **Triggered** counts once even though it cannot distinguish two trigger modes.

## Reading the results

- A level is a stored value scaled to 0–10. It may be inactive. The panel uses that fraction unless a separate estimate is available. Time, frequency, depth, pitch and physical positions remain uncalibrated.
- An ≈ marks travel estimated from a response curve, tentative field, raw word or conflicting copies. In [JSON](../src/patch.ts), `kind` distinguishes levels, switches, raw readings and candidates. `estimatedPosition` is optional and ranges from 0 to 1. Unknown values never default to zero.
- The [byte map](FORMAT.md) gives exact offsets. The [cross-checks](RESEARCH.md#cross-checks) explain the evidence and its limits. File revision and installed firmware are independent. The INIT files supplied with 1.6 and 0.52 are byte-identical.

## Control inventory

The middle column lists inferred readings, including settings that apply only in a particular mode. The last column includes incomplete readings and controls with no established offset.

| Section | Inferred | Remaining uncertainty |
|---|---|---|
| DDS 1 | Range, Super, PW / detune, classic shapes 17–20, wave slots 1–16 and 25, 30, 31 | Code 21 may be noise. Four such files retain different cycles. No local 2′ or slot 13 example. Only one example for each mapped second-bank slot. Slot contents can change. |
| DDS 2 | Range, shape, Normal, X-Fade, Sync, Sub osc, Audio in | Tune is raw. The LFO range changes its curve. Dark Horizon exceeds the presumed panel maximum. One Audio in example. |
| Mixer | Balance and X-Fade split point | The active control depends on DDS 2 range and mode. Some stored balance words vary by voice. The exact split key is unknown. |
| DDS modulator | Pitch destination, ENV 1 pitch amount, PWM / SWM source and amount, cross modulation | LFO 1 pitch amount is a candidate at `0x90A`. Its curve is reproducible. A nonzero reference is missing. |
| VCF | Low-pass cutoff, resonance, drive, keytrack, envelope source and amount, LFO 1 and DDS 2 amounts, HPF Off / Fix / Track, fixed cutoff | The fixed cutoff applies only in Fix mode. Three older Fix saves lack the control word. Only three distinct settings in the other 14. |
| VCA | Source, level, dynamics, LFO 1 amount | Only one Gate example and three Gate + release examples. Revision 2 uses a different gain calculation. |
| Envelopes | Both ADSRs, ENV 1 mode, shared keytrack | ENV 1 attack hold at `0x116` is tentative. Neither decay hold has a confirmed reading. The plots omit hold stages. |
| LFO 1 | Waveform / HF, rate and sync division, Random at maximum rate, phase or pan spread | Mode flags at `0x8D2–3` and delay at `0x11C` are tentative. Free / Once / Reset and their HF meanings remain unresolved. A stored cycle alone cannot show whether a copied DDS wave is active. |
| LFO 2 | Always on vs triggered, DDS destination, pitch depth and filter depth | MW vs MW + AT, VCF and VCA button states, VCA depth and direct wheel assignments remain open. Rate is raw. Delay at `0x126` is tentative. See below. |
| Delay and chorus | Level, time, sync division, feedback when copies agree, chorus mode | Feedback conflicts in 46 files. Glass Arp's stored time disagrees with its sync division. Delay Freeze is a live control. |
| Voice and performance | Voice assignment, binaural, unison stack, octave, glide, pitch bend depth and destination, drift when consistent | Filter bend is a raw coefficient. Drift conflicts in 107 files. No active three-voice unison or +2 octave example. Pitch bend and LFO 2 select the same oscillators in all files. |
| Arpeggiator and sequencer | On, sync, octave range, playback mode, relative tempo | Swing at `0x8EB` has only two observed byte values. Hold, linked sequence number and clock source remain open. Sequence steps live in separate `.qs6` files. |

### LFO 2 and HPF

- **LFO 2 trigger** uses the first block. The outer flags at `0x8F2` and `0x8F4` distinguish 57 always-on and 94 triggered saves. The middle flag can have either value in both groups. The reader leaves AT unknown when triggered.
- **LFO 2 filter depth** is at `0x932` in revisions 4 and later. Its curve matches 141 of 145 internal coefficients. The six earlier files show the coefficient at `0x5C4` directly. Two of them store nonzero coefficients despite zero at `0x932`. Both VCA coefficient lanes are zero in all 906 records. A stored amount cannot establish either [button state](https://files.kraftmusic.com/media/ownersmanual/UDO_Audio_Super_6_Owners_Manual_v14.pdf#page=80).
- **HPF** uses two adjacent flags at `0x8FA`. The files contain 126 Off, 17 Fix and eight Track selections. All 48 Track records follow the low-pass envelope and keytrack coefficients on both channels. The fixed cutoff word at `0x930` predicts the internal cutoff in all 14 newer Fix saves. No cutoff in Hz is inferred.

### Modulation, performance and global state

The [modulation reader](../src/desktop.ts) finds all 377 nonzero cells in the sampled first-block table. There are 372 with a panel target and five pointing at the tentative hold word. The [manual's direct destinations](https://files.kraftmusic.com/media/ownersmanual/UDO_Audio_Super_6_Owners_Manual_v14.pdf#page=90) without a confirmed direct row here are VCA level, both LFO delays, ENV 2 decay, DDS LFO 1 amount, portamento and the tentative ENV 1 hold. An unmapped nonzero word raises a warning with its offset and raw value. An empty table cannot rule out modulation. The last two source labels follow the Desktop panel. Keyboard files can use different bend directions.

Master volume, Mod Amount's current encoder position, record and transport state, pressed keys, pedal state and performance gestures have no reliable saved panel reading. The inspector keeps manual setup, patch selection and global settings separate. It does not reconstruct global tune or transpose, calibration, external clock options, MIDI channel, TX/RX, Local, MPE or hardware configuration from a patch.

## Most informative controlled saves

Use the same Desktop on firmware 1.6. Save an unchanged starting sound twice in spare slots to identify values that change on their own. Return to that sound before each change. Keep the resulting files separate and label them with the actual setting.

1. Set LFO 2 DDS, VCF and VCA to nonzero depths. Save MW, MW + AT and always on. Toggle VCF and VCA separately at unchanged depth. Then change each depth independently.
2. Save LFO 1 Free, Once and Reset with the same triangle, then the three positions in HF. Copy a known alternate wave and switch back. Move LFO 1 delay, LFO 2 delay and DDS LFO 1 amount separately from zero to halfway and maximum.
3. Move ENV 1 attack hold, ENV 1 decay hold and ENV 2 decay hold separately. Record the five swing settings, Hold on and off, and two different linked sequence slots.
4. For feedback and drift, compare an untouched older patch against a save immediately after recall. Save again after explicitly setting zero and then a nonzero amount. A reload and listening check can distinguish a stored default from the sound the instrument actually recalls.
5. Record unison with three voices, DDS 1 Noise and two known second-bank slots. Repeat HPF Fix at minimum and maximum, then Track without moving cutoff.

Run `bun analyze --compare changed.s6 baseline.s6` to compare interpreted settings and count all byte differences. Use `bun analyze changed.s6` for offsets, underlying values, stored modulation and both cycles. Neither command writes to the synth.
