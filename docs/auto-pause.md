# Experimental Android speaker auto-pause

Auto-pause is off by default. Android analyzes the current lesson on device. Remote lessons may need a separate download before analysis starts. The default FFmpeg decoder sends 16 kHz mono PCM blocks to a concurrent Kotlin detector. The optional MediaCodec path decodes the whole track first. Both use the same detector.

The first identifiable speaker seeds the teacher profile. Ten-second windows overlap by one second. Voice profiles update as speech arrives. The detector verifies proposed teacher-to-student turns against nearby speech and checks long gaps for missed replies. Very short unidentified speech after a measured half-second silence can also qualify. These rules recognize voice changes, not question meaning.

The player receives sorted stop snapshots and a conservative playback limit. Pressing Play waits for coverage of the current position. If analysis falls behind, playback waits and resumes when the detector catches up. A deliberate stop waits for Play. Turning on the feature mid-lesson allows existing playback to continue while analysis catches up. Only complete results enter the new cache. Both decoders use versioned cache keys so older results are recomputed once.

## Model files
Obtain the separately licensed weights identified in
[speaker-models/PROVENANCE.md](../speaker-models/PROVENANCE.md), verify their
SHA-256 values, and place them as `speaker-models/segmentation.onnx` and
`speaker-models/embedding.onnx`. The Expo prebuild plugin copies the weights
and notices to Android assets. The weights are not GPL application source.
The MIT segmentation model and the Apache-2.0 embedding model retain their
respective licenses, separate from the app's GPL license.

## Build
Use the official Android toolchain and the repository's npm install / Expo
prebuild flow. The test APK should use a separate application ID and test
signing key so it can coexist with the official app. Do not use production
signing credentials. No iOS auto-pause support is added by this patch.

The bundled FFmpeg decoder targets arm64-v8a. For other ABIs, turn off
**Use FFmpeg for auto-pause** in Settings before enabling auto-pause.
To rebuild the shared library, set `ANDROID_NDK_HOME` to NDK r27d and run

```sh
cd native/ltff
tar xf ffmpeg-7.1.3.tar.xz
bash buildff.sh arm64
bash link.sh arm64
```

Repeat Android prebuild after replacing the library or adding model weights.

## Current validation
A separate direct ONNX Runtime desktop reference detected all 30 audited
teacher-to-student response boundaries in Spanish lesson 3 (zero false
positives). This does not establish Android parity: the native decoder,
resampling, feature extraction and playback timing need phone testing.

## iOS extension hooks (disabled by default)
The patch includes a Swift playback-boundary clock and conditional hooks in
`NativeTrackPlayerImpl` for an iOS timestamp provider. The
`LT_IOS_AUTOPAUSE` Swift active compilation condition is deliberately NOT
enabled; normal iOS builds and UI remain unchanged. An iOS contributor can
implement local ONNX Runtime inference (or load precomputed per-lesson stops),
register `NativeTrackPlayerImpl.autoPauseProvider` to return sorted stop
offsets in seconds for the source URL, enable the flag for the TrackPlayer pod,
and pass `autoPauseSilencesIOS: true` in player update options. Verify
track changes, seeking, playback timing, lock-screen operation, and throttling
of progress events on real iOS hardware before exposing the app switch.
No iOS build or functionality is claimed tested.

## Headset controls
Native auto-pause consumes its current boundary, so a subsequent Play
command resumes toward the next one. The playback service also handles combined headset play/pause commands.
Physical headset and lock-screen testing are still required.
