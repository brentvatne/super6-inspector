# Validation

Checked on 2026-12-12 with the local library, Bun CLI and TypeScript reader. [Control inventory](COVERAGE.md) · [Format](FORMAT.md) · [Cross-checks](RESEARCH.md#cross-checks)

## Results

- `npx tsc --noEmit` and `bun run check` passed. The latter ran 30 tests with 1,216 assertions and built the offline page.
- The production manifest contained the original bytes of all 151 files, once each. The embedded Desktop diagram matched the local PNG and the HTML contained no absolute home directory.
- Comparing against the reader at `f526194` preserved 6,946/6,946 previously available raw readings, 4,182/4,182 normalized levels, 2,107/2,107 interpreted switch labels and 348/348 modulation amounts. The [registry](../src/schema.ts) now has 71 fields including 62 with inferred labels or levels, up from 47 and 42 respectively.
- `bun analyze --list sporty` returned one factory patch. The explicit and default INIT comparisons were identical. Sporty Bass differs from INIT in 41 mapped readings and 9,811 bytes. The previous reader reported 30 and 9,811. A comparison includes meaning changes such as the reversal of cross modulation in Sync.
- Checks against the [published examples](FORMAT.md#sources) covered 66 levels, 36 switch readings and 16 modulation amounts in Sporty Bass, Starburst Keys and Crickets. The Canada test checked seven matching fields. Two additional fields differ from the published Canada example. The references guided the mapping.
- All 151 TypeScript panel renders stayed within control travel limits. All 377 nonzero signed amounts appeared in the generated Mod Assign markup with Values on. Of these, 372 have a panel destination and five have a tentative ENV 1 attack hold label. A synthetic nonzero word in an unmapped row produced a warning and no invented route.
- The [MIDI audit](MIDI.md) returned no reference value for unresolved switches or partial trigger readings. All 39 distinct NRPN addresses matched their CC counterpart plus 1024.

## Corpus

Count each SHA-256 once. These are files, not independent hardware trials. Six records in a file represent related voice states. All 16 long files are from one pack.

| Source | Files | HPF Off / Fix / Track | Nonempty tables | Nonzero cells | Feedback conflicts | Drift conflicts |
|---|---:|---:|---:|---:|---:|---:|
| INIT | 1 | 1 / 0 / 0 | 0 | 0 | 0 | 0 |
| Factory | 64 | 54 / 8 / 2 | 39 | 169 | 38 | 64 |
| Patch Pack 01 | 64 | 56 / 4 / 4 | 30 | 95 | 6 | 40 |
| Hazel Mills | 6 | 3 / 3 / 0 | 3 | 23 | 2 | 1 |
| ST49 | 16 | 12 / 2 / 2 | 16 | 90 | 0 | 2 |
| **Total** | **151** | **126 / 17 / 8** | **88** | **377** | **46** | **107** |

The 71 fields across 151 files give 10,721 readings. The reader reported 9,192 inferred labels or levels (85.7%), 459 raw values (4.3%), 906 candidates (8.5%) and 164 conflicts or missing labels (1.5%). The 164 comprise 107 drift, 46 feedback, six absent HPF settings, four unknown wave codes and one unconfirmed unison size. Six older files have a raw LFO 2 filter coefficient in place of the newer level.

## Limits

Hardware recall, physical calibration, native browser layout and file dialogs remain unverified. Earlier simulated DOM checks covered the empty and populated builds. The final verification used the CLI, library and direct inspection of the build output. The inspector sends no MIDI and never rewrites patches.

Run the [research commands](RESEARCH.md#reproduce) for the independent byte checks. The local catalog and generated reports stay outside source control.
