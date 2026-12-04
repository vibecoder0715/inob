# Assets and Licenses

Code in this repository is MIT (see `LICENSE`).

The skeleton ships no bundled 3D models, sprites, or sound files. `skeleton/objects/` is gitignored except the blueprint `skeleton/objects/sample/sample.yaml`, so your own models, voice clips, and keys stay on your machine.

## Adding Your Own Assets

Check the license of every model, texture, animation, and sound you use. CC0 sources such as Quaternius / Poly Haven (models & textures) and Kenney (audio) are a safe start. Use only your own voice, or a voice you are licensed to use, as a voice-clone reference (`voice/ref.wav`). Keep each file under 95 MB.

## Dr. Bonez and Slash It Out! Assets

### 3D models (Blender 5.2, headless Python — CC0 1.0)

All 3D character models, `.vrma` motion clips, and procedural node-baked character textures in `dr-bonez/` and `slash-it-out/` were generated from scratch by Python scripts in this repository using `skeleton-tools/blender/inob_kit.py`, and are released as **CC0 1.0**:

| Object | File | Script |
| --- | --- | --- |
| Dr. Bonez | `dr-bonez/objects/dr-bonez/model.vrm` + `animations/*.vrma` | `dr-bonez/blender/build_dr_bonez.py` |
| Viper | `slash-it-out/objects/viper/model.glb` | `slash-it-out/blender/build_viper.py` |
| Lavars (normal / rage) | `slash-it-out/objects/lavars-{normal,rage}/model.glb` | `slash-it-out/blender/build_lavars.py --form normal\|rage` |
| Aegis-X (normal / weaponized) | `slash-it-out/objects/aegis-{normal,weaponized}/model.glb` | `slash-it-out/blender/build_aegis.py --form normal\|weaponized` |

Rebuild and compress models with `powershell -File skeleton-tools/blender/build_all.ps1` (uses `skeleton-tools/scripts/optimize-models.mjs` for WebP textures + meshopt geometry).

### Arena Backdrops (`slash-it-out/public/art/` — Poly Haven CC0)

`slash-it-out/blender/render_arenas.py` renders the static 2D arena backdrops (`arena-*.png`) using CC0 HDRIs, PBR textures, and environment props fetched from **Poly Haven** via `slash-it-out/scripts/fetch-polyhaven.py`.

### Procedural Sounds (CC0 1.0)

Synthesizer: `skeleton-tools/sfx/synth.ts` (deterministic seeded oscillators, FM, noise, filters; mono 16-bit 22.05 kHz WAV):

| App | Files | Script |
| --- | --- | --- |
| Dr. Bonez | `objects/dr-bonez/sounds/{rattle,correct,wrong,detach,attach,xray,bell}.wav` | `dr-bonez/scripts/make-sounds.ts` |
| Slash It Out! | `objects/*/sounds/*.wav` (including `viper/sounds/sss.wav`, except third-party `hit.wav` noted below) and `public/sfx/{victory,defeat,transform,deflect}.wav` | `slash-it-out/scripts/make-sounds.ts` |

### Voice Reference & External Audio Clips

The following audio assets inside the app folders are used for local testing and GPT-SoVITS voice cloning:
- `dr-bonez/objects/dr-bonez/voice/ref.wav` (processed from a pre-existing ghost-hunter voice line clip for local GPT-SoVITS voice cloning).
- `slash-it-out/objects/viper/voice/ref.wav` & `slash-it-out/objects/lavars-{normal,rage}/voice/ref.wav` (generated from Apache-2.0 Kokoro-82M neural TTS + procedural DSP timbre sculpting; non-copyrighted).
- `slash-it-out/objects/aegis-{normal,weaponized}/voice/ref.wav` (generated from local speech synthesis for robotic voice reference).
- `slash-it-out/public/sfx/hit.ogg` (and `hit.wav`) (pre-existing SFX clip).
Please replace `dr-bonez/voice/ref.wav` and `hit.ogg` with your own licensed or CC0 audio if redistributing builds publicly.
