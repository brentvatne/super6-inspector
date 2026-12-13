# Auditioning an arbitrary Super 6 patch

Run `bun analyze --midi-audit path/to/patch.s6` to check a file or omit the path to scan the configured library. The command lists candidate readings and controller addresses. It never opens a MIDI port.

## Evidence

The [Desktop manual, p. 103](https://files.kraftmusic.com/media/ownersmanual/UDO_Audio_Super_6_Owners_Manual_v14.pdf#page=103) documents SHIFT → TX/RX E → 2 for receiving 7-bit CC and 14-bit NRPN. The [offline audit](../scripts/midi-audit.ts) pairs 72 of 79 fields with 70 distinct [CC addresses](https://files.kraftmusic.com/media/ownersmanual/UDO_Audio_Super_6_Owners_Manual_v14.pdf#page=121). MIX and split share CC 37. Both performance destinations share CC 61. The 40 continuous fields have 39 distinct [NRPN counterparts](https://files.kraftmusic.com/media/ownersmanual/UDO_Audio_Super_6_Owners_Manual_v14.pdf#page=129). The other 32 are switches or selectors, including the tentative Hold flag. The three LFO 2 enable switches, VCA depth, both decay holds and the linked sequence byte have no confirmed controller here. No file-to-MIDI conversion has been verified on hardware.

- Sporty Bass stores Super mode 1, inferred as Half. The manual assigns Half to CC 24 value 43. Its cutoff word is 4942. The cutoff addresses are CC 74 and NRPN 1098, but the exact 14-bit value is unknown. A display fraction does not establish a transfer curve.
- Of [282 distinct files](VALIDATION.md), 166 have nonzero saved modulation amounts and 89 select identified DDS 1 slots. Together 192 files (68.1%) meet either condition. The tables provide no way to transfer matrix assignments or waveform samples. CC 29 value 107 selects the alternative waveform setting. It cannot specify the contents of a slot. The [Patch Studio author](https://forum.udo-audio.com/t/udo-super-6-patches-studio-randomizer/3915/11) independently reports the matrix limitation.
- HPF Off, Fix and Track correspond to CC 40 values 0, 43 and 85. LFO 2 always on corresponds to CC 60 value 85. Triggered leaves two possible CC values, so the audit omits a reference value. See [remaining gaps](COVERAGE.md) for conflicts and missing controls.
- Unsent settings can carry over from the previous hardware patch. DUMP is reserved in the manual and the [firmware package](https://www.udo-audio.com/super-6-support) for 1.6 documents no patch transfer message.

## Verification before output

Use the same firmware and receive channel for each trial, with MPE off and a known initial state. Change one hardware control, save a separate file and compare its bytes. Then send one documented setting to the synth from the same starting state and compare a second saved file. Check each switch position, endpoints, intermediate values, mode dependencies and unseen patches for each revision. Validate sustain, note release and controller behavior as well as the initial sound. Account for rounding and retain unresolved readings when the inverse is ambiguous.

A future [Web MIDI output](https://developer.mozilla.org/en-US/docs/Web/API/MIDIOutput/send) could preview verified changes and omissions before an explicit send. A complete arbitrary-file recall is beyond the documented MIDI controls.
