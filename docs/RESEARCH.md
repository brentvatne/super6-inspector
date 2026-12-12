# Decoder research

The inspector targets the Super 6 Desktop. Its [manual setup diagram](https://files.kraftmusic.com/media/ownersmanual/UDO_Audio_Super_6_Owners_Manual_v14.pdf#page=18) shows physical control positions. The supplied INIT file stores an ENV 2 decay of 22989 and an ENV 1 release of 17355, even though the diagram shows those sliders at minimum. Use the diagram as the physical reference. The reason for the discrepancy is unknown.

## Patch comparisons

The local corpus contains 151 distinct SHA-256 hashes: 64 factory patches, 64 Patch Pack 01 patches, 6 Hazel Mills patches, 16 ST49 patches and the supplied INIT. Header revisions are 2 (5 files), 3 (1), 4 (128), 5 (1), 7 (13) and 8 (3). The 16 ST49 files contain 36,416 bytes; the other 135 contain 36,224. The common six-block and waveform offsets remain present; this does not establish identical parameter semantics across revisions.

Two selectors match the [three published decoder readouts](FORMAT.md#sources):

| Field | Absolute offset | Evidence |
|---|---|---|
| DDS 1 Super mode | `0x8C1`, byte | Sporty Bass: 1 = Half; Starburst Keys: 2 = On; Crickets: 0 = Off |
| DDS 1 wave selector | `0x8C0`, byte | Sporty Bass: 8 = Wave 8; Starburst Keys: 7 = Wave 7; Crickets: 10 = Wave B |

Across all 151 files, Super mode uses only codes 0, 1 and 2, and both fields agree across all six internal blocks. INIT stores Super mode 0 and wave code 18. Code 18 stores a sawtooth. For selectors 17–20, each selector has one distinct stored cycle across 13, 53, 15 and 9 patches respectively. Fourier amplitudes identify a sine, sawtooth, square and triangle. For example, the saw’s first five harmonics are approximately 17948, 8974, 5983, 4487 and 3590. For selectors 1–16, 52 of 54 stored cycles match the corresponding 8,192-byte factory file in `UDO Waveforms.zip` exactly. Both exceptions select slot 6. Slot 13 has no example. Codes 21, 41, 46 and 47 remain unknown.

The LFO 1 selector at `0x8F5` follows the six CC 16 positions. Stored cycles support triangle (88), square (9) and saw (12). The 14 Random selections store a sine cycle. The HF modes can store sine or other cycles. The file’s samples alone cannot identify the mode.

The published references guided these mappings; there is no independent hardware validation.

### Reference fits

| Candidate | Reading | Sporty Bass | Starburst Keys | Crickets |
|---|---|---:|---:|---:|
| Cutoff | `u16LE(0x916) × 14 / 32767` | 2.112 | 2.881 | 2.086 |
| Published cutoff | Relative scale | 2.1 | 2.9 | 2.1 |
| LFO 2 rate | `u16LE(0x124) × 40 / (3 × 32767)` | 6.594 | 4.291 | 0.332 |
| Published LFO 2 rate | Relative scale | 6.6 | 4.3 | 0.3 |

Those multipliers fit the three rounded references but do not establish the physical control curves. The corpus maxima are 22,937 at `0x916` and 16,524 at `0x124`.

An independent [Sunny Synths editor manual, page 10](https://www.sunnysynths.com/_files/ugd/48bb89_03bdc8e29b0a4ea3a4ba4d8bac4b0aa4.pdf?index=true#page=10) reports inferred maxima of 22,937 for cutoff, 12,287 for VCA LFO 1 amount, 19,198 for arp tempo, 20,320 for LFO 2 rate and 32,512 for LFO 1 delay. It also warns that field positions and limits remain partly uncertain. Its cutoff maximum corroborates the candidate offset, but neither candidate formula has a validated panel-position interpretation. The reader divides cutoff by 22937 and tempo by 19199 for relative display. LFO 2 rate remains raw.

### Cross-checks

The [research script](../scripts/research-patches.ts) compares independent locations within each file. Repeated data can expose a relationship without proving the name of a control.

- In the 135 short files, keytrack code `0x8DE` predicts the word at `0x7C4` in all cases. Off gives 0 (55 files), Half gives 14746 (50), On gives 32767 (30). Subtracting the signed word at `0xC4` from cutoff also gives the expected 0, 3277 or 9830 in 134 cases.
- The 128 shorter files outside DDS 2 LFO range all satisfy `abs(u16(0xC2) − 2048 × range − 5120 − u16(0x914)/9.6) ≤ 40`. This is evidence for the tune field. The relation breaks down in newer layouts.
- In 150 of 151 files, `0xEA` is within two counts of 16384 plus half the PW/detune word. The nonzero state of `0xCA` agrees with nonzero PW/detune and Super enabled in 150 files. The [manual](https://files.kraftmusic.com/media/ownersmanual/UDO_Audio_Super_6_Owners_Manual_v14.pdf) describes both functions on the same fader.
- Delay feedback is stored in two candidate words at `0x92A` and `0x4B84`. They agree in 105 files. In all 46 disagreements only the first is zero. Pedal and bend feedback coefficients at `0x4BE4`, `0x4C64` and `0x4C44` match saved amounts across all 151 files.
- Drive codes 0, 1 and 2 at `0x8DB` occur in 42, 86 and 23 files. Their maximum gain words at `0xE2` are 26870, 30146 and 32767 respectively. Codes 0, 1 and 1 match the three published patches. INIT stores code 1 while the diagram shows Off. Dynamics at `0x8DF` matches Off, Half and Off. Neither switch has a code 2 example among the published readings.
- For VCA level, `0.4 × u16(0x912) + 32767 × (base − driveAdjustment)` predicts the signed word at `0x4C6` within two counts in 138 of 151 files. The fitted base is 0.49 for Poly 1 and Poly 2, 0.53 for Solo and Legato, and 0.46 for Unison. Subtract 0.11 only for drive code 2. The three published levels differ from the relative positions shown here. The cause and the 13 exceptions remain unresolved.
- The flags at `0x8DC–0x8DD` also vary with envelope coefficients. There is no confirmed non-Off HPF reference. The candidate hold and delay words at `0x116` and `0x11C` are nonzero in 21 and 74 files respectively. All three references read zero for both.

### Saved modulation amounts

Signed little-endian 16-bit words divided by 4,096 reproduce all 16 displayed modulation amounts in the three references: 10 in Sporty Bass, 1 in Starburst Keys and 5 in Crickets. Maximum absolute error is 0.04765625 on the reference display scale. This is a fit to the discovery references, not an independent test.

Examples: `0x97A` contains PED/CV → Cross Mod in Sporty Bass and Starburst Keys; `0xAE4` matches ENV 1 → DDS 2 Tune in Crickets. The reproducible report lists every observed offset and amount. The INIT region `0x934–0xCDF` is all zero.

The reader maps the 8 × 8 grid from `0x960 + 16 × destination + 2 × source` with zero-based indices in [Desktop panel order](https://files.kraftmusic.com/media/ownersmanual/UDO_Audio_Super_6_Owners_Manual_v14.pdf#page=86). It also reads selected later rows. For example, every signed word in the pedal and bend cross-mod cells (`0x97A`, `0x97C`) matches the corresponding coefficient at `0x134 + 0x180` and `0x134 + 0x380`, including 6 and 3 nonzero values respectively. Aftertouch, velocity and ENV 1 amounts in the filter DDS 2 row match the coefficients at `0x13C` plus `0x200`, `0x80` and `0x600` (8, 4 and 5 nonzero). The [row list](../src/desktop.ts) is inferred. Keyboard patches can give the last two sources a different meaning.

The application displays 348 nonzero saved amounts across 81 of the 151 patches. Three named Hazel patches—AT → Delay Level, ENV 1 → Delay Time and ENV 1 → LFO 1 Rate—have no nonzero words there. Other routing data exists earlier in the blocks. The connection between saved tables, active coefficients and file revisions is unresolved. Desktop source labels also differ from the keyboard's bend-direction labels; consult the [Desktop matrix reference](https://www.bhphotovideo.com/lit_files/1113799.pdf#page=86).

## Firmware

A search of the full update found no exact matches for 8,948 distinct INIT windows of 16 bytes, sampled at even offsets and retaining windows with at least five distinct byte values. This rules out those literal fragments only.


Input: `xos_v1.6.bin`, 2,716,704 bytes, SHA-256 `062bc652e6b68266691eb7855c5fb5f47ba6d0b6aa88b6d976b4db0cb58b8282`.

- Initial vector words specify stack `0x204026F8` and Thumb reset `0x00400DF1`. Static disassembly at base `0x00400000` yields coherent startup code.
- The readable boot code at `0x401160` validates image metadata and compares a 20-byte digest. `0x401108` accesses the integrity-check peripheral at `0x40048000`, consistent with the [SAM E70 header](https://docs.rtems.org/doxygen/main/same70q20_8h_source.html). This is not evidence of an AES decryptor.
- The handoff at `0x401020` takes vector words from `0x404000` or `0x420000`. The corresponding update-file bytes are not recognizable vector tables. A scan of the entire file finds only the initial plausible Cortex-M vector table.
- `0x3000–0x3FFF` is constant `0xA5`; the 4,096-byte samples at `0x4000` and `0x10000` have entropy 7.953 and 7.955 bits per byte. Repetition also exists: one 16-byte prefix appears 379 times, all at 512-byte boundaries; one complete 512-byte sector repeats 257 times.
- Bounded gzip/zlib probes found no complete stream among 31 gzip and 335 zlib signature candidates. Each probe allowed at most 1 MiB of input and output. 184 zlib candidates requested a dictionary; 182 candidates failed data validation. This does not rule out other compression or dictionary-dependent streams.
- XOR trials using the most frequent 16-, 512- and 1,024-byte blocks as repeated masks did not recover a plausible application vector or patch signature. Suffix SHA-1/SHA-256 checks over three starting offsets did not match.

All three local firmware archives yielded the same image hash. From `0x4000`, there are 5274 complete sectors and a 32-byte remainder. Relative to the most common sector, 122 sectors match at least the first 16 bytes and then diverge. None of the 5017 differing sectors matches a later aligned 16-byte block after the first mismatch. No literal `SUPER6 PATCH`, `patch_banks` or `.s6` occurs in the file.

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
