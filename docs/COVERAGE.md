# Which Super 6 Desktop settings can the inspector read?

On the same 160 files and 72 fields, the [reader](../src/schema.ts) gives **10,425 of 11,520 readings (90.5%)** a label or relative level without a detected conflict. The earlier reader gave 10,046 (87.2%). Both LFO delays account for 320 of the 379 additional readings. [Validation](VALIDATION.md) gives the breakdown.

The expanded inventory covers **79 fields in 282 distinct files**. It includes 33 selectors including the partial LFO 1 mode, 39 levels, two raw fields and five tentative mappings. Across all files, 19,227 of 22,278 readings (86.3%) have an inferred label or level without a detected conflict. This includes inactive controls and partial labels such as **Triggered**. It counts unavailable fields against coverage, including both possible decay holds in the 253 pre-revision-8 files. It excludes controls with no identified field. Hardware accuracy remains unmeasured.

## Reading the results

- The [305-file checks](VALIDATION.md#additional-patch-checks) cover stored waves and modulation coefficients. The [422-file checks](VALIDATION.md#saved-voice-checks) compare saved voice and delay values with predictions. Neither adds controls to the inventory.
- Levels use 0–10 or −10 to +10 for signed LFO 2 depths. An ≈ marks an estimate. A stored amount can be inactive. When panel and voice values disagree, both remain visible. Recall priority is unknown.
- The [JSON report](../src/patch.ts) distinguishes levels, switches, raw words and candidates. `estimatedPosition` is optional and ranges from 0 to 1. The inspector leaves unknown positions blank.
- The [byte map](FORMAT.md) gives offsets. The [patch checks](RESEARCH.md#documented-forum-patches) give evidence and exceptions. File revision and installed firmware are separate. The INIT files supplied with 1.6 and 0.52 are byte-identical.

## Control inventory

| Section | Inferred | Remaining uncertainty |
|---|---|---|
| DDS 1 | Range, Super, PW / detune, classic shapes, Noise, slots 1–17, 19, 20, 23–25, 30, 31 | Two early PW inputs conflict with the pulse width base. Slot 13 has no example. Each known second-bank slot has one. Noise can retain an old cycle. |
| DDS 2 | Range, shape, Normal, X-Fade, Sync, Sub osc, Audio in, approximate pitched interval | Tune stays raw in LFO range and above 32767. No calibrated knob position. One Audio in example. |
| Mixer | Balance and X-Fade split point | The active control depends on DDS 2 mode and range. The split key and the reason for some per-voice differences remain unknown. |
| DDS modulator | Pitch destination, LFO 1 and ENV 1 amounts, PWM / SWM source and amount, cross modulation | Cuboid has two empty flag pairs for destination and PWM source. The interval scale is uncalibrated. |
| VCF | Cutoff, resonance, drive, keytrack, envelope source and amount, LFO 1 and DDS 2 amounts, HPF Off / Fix / Track, fixed cutoff | Three early Fix saves expose a coefficient only. The envelope follows the low-pass filter in all 13 Track patches, but keytracking differs in Submariners. |
| VCA | Source, level, dynamics, LFO 1 amount | Three Gate and six Gate + release examples. Revision 2 uses a different gain calculation. |
| Envelopes | Both ADSRs, ENV 1 attack hold, mode and keytrack | ENV 2 attack conflicts with its base in 14 files. ENV 2 keytrack is unresolved. Both decay holds are tentative. Plots omit holds. |
| LFO 1 | Waveform / HF, Once for ordinary revision 8 waves, rate, sync division, delay, Random at maximum rate, L/R phase | Free, Reset, HF routing and earlier mode labels remain tentative. Clave disagrees with the suggested HF order. Cuboid has conflicting waveform flags. Stored phase does not establish pan spread in the 33 binaural-off files. |
| LFO 2 | Always on vs triggered, DDS / VCF / VCA enables, DDS destination, three depths, delay, relative rate from revision 7 | MW vs MW + AT, physical units, negative DDS depth, exact lights and the rate scale in older files still need verification. |
| Delay and chorus | Level, time, sync division, feedback when copies agree, chorus mode | Feedback conflicts in 52 files. Glass Arp and Mega’s Sinuous Tine Keys each have conflicting delay and LFO 1 timings. SuperBooth Maj3rd Arp has a level mismatch. |
| Voice and performance | Voice assignment, binaural, unison stack, octave, glide, pitch bend depth and destination, drift when consistent | Filter bend is a signed coefficient. Drift conflicts in 146 files. Twenty revision 8 patches have zero bend coefficients despite nonzero input. One active three-voice unison example. |
| Arpeggiator and sequencer | On, sync, octave range, playback mode, relative tempo and estimated internal BPM | Swing, Hold and linked sequence are tentative. External clock can override tempo. Sequence steps live in separate `.qs6` files. |

### LFO 2 and HPF

- **Trigger**. The outer flags at `0x8F2` and `0x8F4` distinguish 103 always-on and 179 triggered saves. Both groups contain both values of `0x8F3`. No confirmed MW-only example separates the triggered modes.
- **Destinations**. The [enable flags](RESEARCH.md#filter-and-performance) distinguish 17 disabled DDS assignments, two disabled VCF assignments and two disabled VCA assignments with retained nonzero depths. The [panel](../src/panel.ts) keeps switch state and depth separate. A coefficient conflict leaves the corresponding lights unknown.
- **VCF and VCA**. The reader shows signed relative depths from revisions 4 and 6 respectively. Of eight earlier VCF saves, four support a depth estimate from equal, nonzero coefficients. Earlier VCA readings are unavailable.
- **HPF**. Two adjacent flags at `0x8FA` give 222 Off, 47 Fix and 13 Track. The fixed cutoff input at `0x930` predicts both internal cutoff words in all 44 newer Fix files, covering 22 distinct inputs. Frequency in Hz is unknown.

### Modulation, performance and global state

The [modulation reader](../src/desktop.ts) finds 726 first-block amounts and 21 mod-wheel amounts in 174 of 305 files. All 747 have a panel target. Three entries across two Worble Arp files match both keyboard right bend and Desktop note number. They keep the label **Source 8**. Pressure Waves, Xtal Sphere and Hammered Strings show both competing amounts and identify which one matches the saved coefficient. An empty table cannot rule out modulation. The first word of each extension entry and unused rows such as a possible portamento destination remain unconfirmed.

Master volume moves from zero to 0 dB on the first patch and stays there as a visual reference. The inspector has no reliable patch reading for master volume, the current Mod Amount encoder position, transport state, delay freeze, pedals or performance gestures. It does not infer global tune, transpose, calibration, MIDI channel, TX/RX, Local, MPE or hardware configuration from a patch.

## Follow-up checks

Use five backed-up slots, one per swing setting. Cover both sets of LFO modes, the four VCF/VCA button combinations at constant depth, both decay holds and both LFO delays. Record the DDS lights. If testing pan, keep binaural off throughout and move LR PHASE independently.

For unresolved conflicts, compare an older patch with a fresh save immediately after recall and another after explicitly setting the control. Listening or observing the hardware is necessary to establish which value it recalled. For linked sequences, note the selected slot and leave sequence recording off.

Use `bun analyze --compare changed.s6 baseline.s6` for interpreted differences and the number of changed bytes. Use `bun analyze changed.s6` for raw values, offsets, modulation amounts and both cycles. Neither command writes to the synth.
