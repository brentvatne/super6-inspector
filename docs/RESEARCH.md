# Decoder research

The inspector targets the Super 6 Desktop. Its [manual setup diagram](https://files.kraftmusic.com/media/ownersmanual/UDO_Audio_Super_6_Owners_Manual_v14.pdf#page=18) shows physical control positions. The supplied INIT file stores an ENV 2 decay of 22989 and an ENV 1 release of 17355, even though the diagram shows those sliders at minimum. Use the diagram as the physical reference. The reason for the discrepancy is unknown.

## Patch comparisons

The local corpus contains 151 distinct SHA-256 hashes: 64 factory patches, 64 Patch Pack 01 patches, 6 Hazel Mills patches, 16 ST49 patches and the supplied INIT. Header revisions are 2 (5 files), 3 (1), 4 (128), 5 (1), 7 (13) and 8 (3). The 16 ST49 files contain 36,416 bytes; the other 135 contain 36,224. The common six-block and waveform offsets remain present; this does not establish identical parameter semantics across revisions.

Two selectors match the [three published decoder readouts](FORMAT.md#sources):

| Field | Absolute offset | Evidence |
|---|---|---|
| DDS 1 Super mode | `0x8C1`, byte | Sporty Bass: 1 = Half; Starburst Keys: 2 = On; Crickets: 0 = Off |
| DDS 1 wave selector | `0x8C0`, byte | Sporty Bass: 8 = Wave 8; Starburst Keys: 7 = Wave 7; Crickets: 10 = Wave B |

Across all 151 files, Super mode uses only codes 0, 1 and 2, and both fields agree across all six internal blocks. INIT stores Super mode 0 and wave code 18. Code 18 stores a sawtooth. For selectors 17–20, each selector has one distinct stored cycle across 13, 53, 15 and 9 patches respectively. Fourier amplitudes identify a sine, sawtooth, square and triangle. For example, the saw’s first five harmonics are approximately 17948, 8974, 5983, 4487 and 3590. For selectors 1–16, 52 of 54 stored cycles match the corresponding 8,192-byte factory file in `UDO Waveforms.zip` exactly. Both exceptions select slot 6. Slot 13 has no example. Code 21 occurs four times and retains three distinct cycles. Codes 41, 46 and 47 each match the corresponding Pack 3 cycle at slots 9, 14 and 15. This supports second-bank slots 25, 30 and 31. No other second-bank code has a local example.

The LFO 1 selector at `0x8F5` follows the six CC 16 positions. Stored cycles support triangle (88), square (9) and saw (12). The 14 Random selections store a sine cycle. The 28 HF selections retain 24 sines and four factory cycles. Two of those four match the DDS 1 cycle and two differ. The file’s samples alone cannot identify the mode.

The published references guided these mappings; there is no independent hardware validation.

### Reference fits

| Candidate | Reading | Sporty Bass | Starburst Keys | Crickets |
|---|---|---:|---:|---:|
| Cutoff | `u16LE(0x916) × 10 / 22937` | 2.155 | 2.940 | 2.129 |
| Published cutoff | Relative scale | 2.1 | 2.9 | 2.1 |
| LFO 2 rate | `u16LE(0x124) × 10 / 24575` | 6.594 | 4.291 | 0.332 |
| Published LFO 2 rate | Relative scale | 6.6 | 4.3 | 0.3 |

Those multipliers fit the three rounded references but do not establish the physical control curves. The corpus maxima are 22,937 at `0x916` and 16,524 at `0x124`.

An independent [Sunny Synths editor manual, page 10](https://www.sunnysynths.com/_files/ugd/48bb89_03bdc8e29b0a4ea3a4ba4d8bac4b0aa4.pdf?index=true#page=10) reports inferred maxima of 22,937 for cutoff, 12,287 for VCA LFO 1 amount, 19,198 for arp tempo, 20,320 for LFO 2 rate and 32,512 for LFO 1 delay. It also warns that field positions and limits remain partly uncertain. Its cutoff maximum corroborates the candidate offset, but neither candidate formula has a validated panel-position interpretation. The reader divides cutoff by 22937 and tempo by 19199 for relative display. LFO 2 rate remains raw.

### Cross-checks

The [research script](../scripts/research-patches.ts) compares locations in each save independently of the reader. Use signed 16-bit little-endian words for coefficients. Add `3200 × i` for voice record `i` from 0 to 5. Panel settings come from the first record. The six records are related observations. All fits below use the discovery files.

#### Controls and travel

- **Phase, filter LFO 1 amount and ENV 2 sustain** at `0x120`, `0xF8` and `0xF4` follow the same square table. For each integer `j` from 0 to 1023, set `q = min(32767, round(32768 × max(0, (j − 20)/983)²))`. All 453 readings occur in that table. Each of the 112, 71 and 77 interior readings respectively identifies a single index. The panel estimates the midpoint `(32j + 15.5)/32767`. A stored zero fits 24 indices and maximum fits 21, so the display uses the end stops. The list and the reported level still use `q/32767`. Of 19 interior ST49 readings different from INIT, 18 match `j = (258n) >> 5` for an integer `n` from 0 to 127. Dark Horizon's sustain is the exception.
- **DDS 2 tune** at `0x914` and range `r` at `0x8CD` predict pitch `0xC2` in all 135 short saves. For input `x`, use `floor(0.7x)` in LFO range and `2048r + 6827 + floor(21(x − 16384)/200)` elsewhere. The long saves use a different pitch response. Dark Horizon stores 34123 and gets no estimated position.
- **DDS 2 mode** predicts three flags in all 906 records. LFO range sets `0x8F6`, Sub osc sets `0x8D0`, and hard sync sets `0x8CE`. [Hard sync reverses cross modulation](https://files.kraftmusic.com/media/ownersmanual/UDO_Audio_Super_6_Owners_Manual_v14.pdf#page=64). There is just one Audio in example.
- **X-Fade** uses the split `s` at `0x4B94`. Let `n = round(3 × word(0x4CE)/512 − 32.5) − 12 × (byte(0x8E3) − 2)`. Positive `1366n − 2s` predicts that the first oscillator gain at `0x4E2` falls below its patch maximum, otherwise the second at `0x4E4` falls. This holds in 46/48 short records vs 41/48 using MIX at `0x910`. Both misses are in Koepenick. In Glisten, the only long X-Fade save, `16384 + 1366n − 2s` gives all six words at `0x53E` exactly.
- **PW / detune** at `0x92C` explains `0xEA` within two counts of 16384 plus half the input in 150/151 saves. Nonzero spread at `0xCA` agrees with nonzero detune and Super enabled in 150/151. The flags at `0x8D8–9` gate PWM at `0x56A` and `0x6EA` in all 906 records.
- **Glide** at `0x91A` equals `0x132` in Poly 1 and Solo. The latter is zero in the other voice modes in this sample. The rule holds in 906/906 records. In all 19 active Unison saves, relative pitch intervals support the four observed stack settings at `0x4B61`. The single code 0 example uses Legato.

#### Filter and amplifier

- **HPF** uses `0x8FA–B`. Paired cutoff words `0x538` and `0x53A` agree in all 906 records and are zero exactly when off. For Fix from revision 4 onward, `10813 + ((21955 × word(0x930)) >> 15)` predicts 14/14 cutoffs. Input 17367 occurs 12 times, 10320 and 13674 once each. Three earlier Fix saves store zero at `0x930` and cutoff 21496. In 48/48 Track records, `0x738 = (3 × word(0x6C4)) >> 2` and `0x838 = word(0x7C4) >> 1`. Add 2 to the left offsets and 16 to the right for the second channel.
- **Filter keytrack** codes 0, 1 and 2 predict coefficients 0, 14746 and 32767 at `0x7C4` and `0x7D4` in all records. Filter source flags select ENV 1 in 123 saves, both in 19 and ENV 2 in nine. All nine clear the ENV 1 term at `0x4C8`.
- **Drive** codes 0, 1 and 2 occur in 42, 86 and 23 saves. Gain ceilings at `0x4E2` and `0x4E4` are 26870 and 23265 for Off, 32767 and 29491 for 2. For 1 add `clamp((13107 × word(0x4E0)) >> 16, 0, 3276)` to both Off ceilings, using first-record resonance. Subtract one from both ceilings for revisions 4 and 5. In 906/906 records neither gain exceeds its ceiling and at least one reaches it. INIT stores drive 1 while the setup illustration shows Off.
- **VCA level** at `0x912` predicts both `0x4C6` and `0x4D6` in 1,752/1,752 comparisons from 146 saves above revision 2. Index `[16057,17367,17367,15074,16057]` by voice mode, add `(13107 × level) >> 15`, add 655 for HPF Track and subtract 3604 for drive 2. The five revision 2 saves use another calculation. Only the three VCA source code 2 examples extend the fixed release at `0x104` from 4915 to 19661.

#### LFOs and time

- **LFO 1 waveform** follows `0x8F5`. The four Random saves at maximum rate are the only files with `0x8C4` set, consistent with [white noise at maximum](https://files.kraftmusic.com/media/ownersmanual/UDO_Audio_Super_6_Owners_Manual_v14.pdf#page=58). The flags at `0x8D2–3` are 00, 10 and 01 in 69, 59 and 23 files in byte order. The files cannot establish the switch labels.
- **Clock sync** is set in the first record of 27 files and none of their later copies. Index the [LFO 1](https://files.kraftmusic.com/media/ownersmanual/UDO_Audio_Super_6_Owners_Manual_v14.pdf#page=55) and [delay](https://files.kraftmusic.com/media/ownersmanual/UDO_Audio_Super_6_Owners_Manual_v14.pdf#page=66) division tables with the setting shifted right by 11. For tempo word `t` and duration `b` in beats, `round(92160000b/t)` predicts the shared delay time in 26/27. Outside HF modes, `round(2048 log₂(t/b) − 13610.8)` predicts LFO 1 rate within one count in 15/17. Glass Arp misses both and ENV1toDELT misses LFO 1. The reader shows the selector, not measured playback. Tempo words range from 960 to 19199 plus a zero. A single multiplier cannot fit the documented 30–300 BPM range.
- **LFO 2 trigger** uses the first three bytes at `0x8F2`. In file order 001 and 011 give full level at `0x122` in 342/342 records across 57 saves. For 100 and 110 the level is zero in 563/564 records across 94 saves. In the remaining record, DoubleArp stores 3584. Multiplying the aftertouch coefficient at `0x4C04` by 3584 and shifting right 15 predicts exactly the 913 difference between `0x4C84` and `0x4B84`. One example cannot establish that 110 means MW + AT.
- **LFO 2 rate** at `0x124` has two estimated scales. The short files use the three published readings. Nine of 16 ST49 saves retain INIT's 15991. Six of the other seven equal `floor(258n × 5/8)` for `n = 46, 75, 79, 85, 93, 96`. Dark Horizon misses. This suggests a maximum of `floor(32767 × 5/8) = 20479` for the long files. The 5/8 ratio also links the editor's reported 32512 and 20320 maxima. The sample does not establish frequency.
- **LFO 2 VCF depth** at `0x932` predicts `0x5C4` with `(18773 × q) >> 16`, using the square table above with `j = input >> 5`. In revisions 4 and later this matches 141/145. Each miss has a revision 4 counterpart with the same input and a different coefficient. Glass Arp, dwrbudr, Take Me Home and Dilijan differ by +46, −11, +43 and +50. Earlier ENV1toDELT and ENV1toLFO1R store zero input but coefficients 800 and 5063. The proposed VCA coefficients `0x5C6` and `0x5D6` are always zero.
- **Pitch** uses `q = min(32767, round(32768 × max(0, ((x >> 3) − 81)/3933)³))`. Multiply by the gain, then shift right 15. The corresponding destination flags gate each oscillator. Gain 2048 predicts LFO 2 pitch from `0x902` in 906/906 records and bend from `0x900` in 900/906. All six bend misses are in Haunted. For ENV 1 at `0x904` gains 12616 short and 12288 long match 906/906. The suspected LFO 1 pitch input at `0x90A` with gain 18678 predicts all 906 words at `0xE8`. Only a controlled save can establish the latter name. The VCF bend coefficient `0x3C4` repeats at `0x3D4`, `0x444` and `0x454` in all 906 records.

#### Conflicting words

In all 151 saves the five later records agree on the internal revision at `0x84 + 3200i` for `i = 1…5`. Of 117 files with internal revision 2, 107 have inconsistent drift, 46 have inconsistent feedback and 44 have both. All 34 with internal revision 3 agree on both. The outer revision alone does not separate the groups.

- **Drift** has a panel input at `0x92E` and a depth at `0x106`. The cubic response above matches 44/151 saves. The 107 conflicts all have input 6553 and depth zero instead of the expected 216. Three Hazel Mills files share both wave cycles and the full modulation table with their nearest factory matches, differing in just one, two and one of the 23 panel words at `0x900–0x92C`. In all three pairs the Hazel Mills input is 0 and the factory input 6553. Both depths are zero. The matches are ATtoENV1D with Canada, VELtoVCFDDS2 with In The Valleys and XRes with Bell Harp.
- **Independent drift test**. For address `a`, fit one integer `k` per file so that `word(a + 0x400) − word(a) = (k × word(a + 0x100)) >> 13` across all six records. Use the rates `0x11A` and `0x124` with one of the two proposed delays `0x11C` and `0x126`. Without consulting the drift settings, each fit finds a unique answer in 148 files and predicts 888/888 values of the omitted delay. The other three have zero drift coefficients. All 107 disputed saves have `k = 0`. Only 37 of the 40 positive depths give a nonzero multiplier. These results describe state at save time. The load-time choice is unknown.
- **Delay candidates**. Across the 64 base words from `0xC0` through `0x13E`, eight have drift coefficients with absolute peak 16000–16384. Six are envelope attack, decay and release. The other two follow LFO rates and are nonzero in 74 and 51 saves. All four nonzero ST49 examples at `0x11C` are multiples of 258. These clues favor time controls. Both still lack independent nonzero references.
- **Delay feedback**. The first word `0x92A` agrees with `0x4B84` in 105 saves. In the remaining 46 the first is zero and `0x4B84` and `0x4C84` agree on a nonzero value. In short saves, let `g = min(32767, 28672 + (time >> 1)) − max(0, (feedback >> 1) − 12288)` using time at `0x4B82`. Then `(word(0x928) × g) >> 15` predicts level at `0x4B80` in 134/135 files using the shared feedback. Only four conflicts distinguish the two predictions. All four favor the shared value. A shared estimate keeps both stored values visible.

### Saved modulation amounts

Signed little-endian 16-bit words divided by 4,096 reproduce all 16 displayed modulation amounts in the three references: 10 in Sporty Bass, 1 in Starburst Keys and 5 in Crickets. Maximum absolute error is 0.04765625 on the reference display scale. This is a fit to the discovery references, not an independent test.

Examples: `0x97A` contains PED/CV → Cross Mod in Sporty Bass and Starburst Keys; `0xAE4` matches ENV 1 → DDS 2 Tune in Crickets. The reproducible report lists every observed offset and amount. The INIT region `0x934–0xCDF` is all zero.

The reader maps the 8 × 8 grid from `0x960 + 16 × destination + 2 × source` with zero-based indices in [Desktop panel order](https://files.kraftmusic.com/media/ownersmanual/UDO_Audio_Super_6_Owners_Manual_v14.pdf#page=86). It also reads selected later rows. For example, every signed word in the pedal and bend cross-mod cells (`0x97A`, `0x97C`) matches the corresponding coefficient at `0x134 + 0x180` and `0x134 + 0x380`, including 6 and 3 nonzero values respectively. Aftertouch, velocity and ENV 1 amounts in the filter DDS 2 row match the coefficients at `0x13C` plus `0x200`, `0x80` and `0x600` (8, 4 and 5 nonzero). The [row list](../src/desktop.ts) is inferred. Keyboard patches can give the last two sources a different meaning.

A scan of every two-byte cell from `0x960` to `0xCDF` found 377 nonzero amounts across 88/151 files (58.3%). The later five blocks have no nonzero amounts in that range. The extra rows are PW / detune (`0xA30`, nine), delay time (`0xB00`, two), delay feedback (`0xB10`, one), oscillator mix (`0xB30`, twelve) and probable ENV 1 attack hold (`0xC50`, five). These account for 29 amounts. Three Hazel Mills files named ATtoDELAYLEV, ENV1toDELT and ENV1toLFO1R have zero in every cell. The presence or absence of an active route cannot be determined from the name or table alone.

The four nonzero `0xC52` amounts uniquely match the coefficient column at `0x616`. The nonzero `0xC56` amount matches `0x196`. Subtracting the LFO 2 and velocity row offsets gives the same base word `0x116`. Strumpet stores 7505 at `0x196` with half dynamics. Let `v = 128 − (32768 − word(0x4CC))/128`. Then `word(0x116) + ((7505 × v) >> 7)` gives all six words at `0x516`. The other 900 records copy the base unchanged.

The [manual on envelope stages](https://files.kraftmusic.com/media/ownersmanual/UDO_Audio_Super_6_Owners_Manual_v14.pdf#page=46) and its [direct destination table](https://files.kraftmusic.com/media/ownersmanual/UDO_Audio_Super_6_Owners_Manual_v14.pdf#page=90) make attack hold the leading explanation. UDO [added decay holds to both envelopes](https://forum.udo-audio.com/t/super-6-firmware-update-v0-27/801/1). The words between decay and sustain at `0x110` and `0xF2` and all 15 associated coefficient rows are zero for every record. That provides no positive evidence of their meaning.

## Firmware

A search of the full update found no exact matches for 8,948 distinct INIT windows of 16 bytes, sampled at even offsets and retaining windows with at least five distinct byte values. This rules out those literal fragments only.


Input: `xos_v1.6.bin`, 2,716,704 bytes, SHA-256 `062bc652e6b68266691eb7855c5fb5f47ba6d0b6aa88b6d976b4db0cb58b8282`.

- Initial vector words specify stack `0x204026F8` and Thumb reset `0x00400DF1`. Static disassembly at base `0x00400000` yields coherent startup code.
- The readable boot code at `0x401160` validates image metadata and compares a 20-byte digest. `0x401108` accesses the integrity-check peripheral at `0x40048000`, consistent with the [SAM E70 header](https://docs.rtems.org/doxygen/main/same70q20_8h_source.html). This is not evidence of an AES decryptor.
- The handoff at `0x401020` takes vector words from `0x404000` or `0x420000`. The corresponding update-file bytes are not recognizable vector tables. A scan of the entire file finds only the initial plausible Cortex-M vector table.
- `0x3000–0x3FFF` is constant `0xA5`; the 4,096-byte samples at `0x4000` and `0x10000` have entropy 7.953 and 7.955 bits per byte. Repetition also exists: one 16-byte prefix appears 379 times, all at 512-byte boundaries; one complete 512-byte sector repeats 257 times.
- Bounded gzip/zlib probes found no complete stream among 31 gzip and 335 zlib signature candidates. Each probe allowed at most 1 MiB of input and output. 184 zlib candidates requested a dictionary; 182 candidates failed data validation. This does not rule out other compression or dictionary-dependent streams.
- XOR trials using the most frequent 16-, 512- and 1,024-byte blocks as repeated masks did not recover a plausible application vector or patch signature. Suffix SHA-1/SHA-256 checks over three starting offsets did not match.

The three copies of the 1.6 archive yielded the same image hash. From `0x4000`, there are 5274 complete sectors and a 32-byte remainder. Relative to the most common sector, 122 sectors match at least the first 16 bytes and then diverge. None of the 5017 differing sectors matches a later aligned 16-byte block after the first mismatch. No literal `SUPER6 PATCH`, `patch_banks` or `.s6` occurs in the file.

The payload transform remains unknown. Repeated sector prefixes are compatible with a deterministic transform reset at sector boundaries, but do not identify an algorithm. No patch-loading routine, parameter table or conversion function has been recovered. Further firmware work needs evidence of the update decoding stage, not more arbitrary curve fitting or an assumption that disassembling encoded bytes yields code.

### Published work

[Anton reports attempting firmware reverse engineering](https://forum.udo-audio.com/t/advances-of-llm-and-firmware-update/4096) for patch dumping and control-position feedback. The visible thread contains no code, disassembly or payload-format details; the implementation is unverified here. Searches for UDO firmware decryption, disassembly and Ghidra work found no reusable technical write-up.

[Goodweather's editor thread](https://forum.udo-audio.com/t/super-6-editor/813/33) documents patch-file reverse engineering and subsequent receipt of the structure from UDO. This is evidence about `.s6` files, not firmware decoding.

## Reproduce

Run from the project directory. Both scripts read inputs without modifying them and print JSON; missing files and unexpected errors fail visibly.

```sh
bun scripts/research-patches.ts patch-sources.local.json
```

The local configuration lists `{id, path}` sources, where each path is a patch file or directory. Relative paths resolve beside the configuration. Duplicate file contents are counted once. The factory source must include the three reference patches.

```sh
bun scripts/inspect-firmware.ts /path/to/xos_v1.6.bin
```

Generated reports and disassembly are kept locally under `research/` and excluded from source control. Original patches and firmware are unchanged.
