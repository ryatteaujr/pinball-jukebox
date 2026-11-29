# Pinball Jukebox

A local, full-screen jukebox built from the editable Wintergatan Marble Machine v07 and Optimus performer v03. The glass dome, burgundy enamel, nickel grille, and feet share a single studio-style cabinet image. The robot and machine render live inside the dome. The four song selectors and playback controls fit into the cabinet. Open **3D View & Controls** for the camera views and input guide. The cabinet generation prompt is in `references/cabinet-art-direction.md`.

## Start

From this folder run `python serve.py`. Open the URL printed in the terminal (normally `http://127.0.0.1:8766/`). If that port belongs to another project, the launcher selects the next free port and writes it to `runtime.json`. No build step, paid service, or internet connection is required.

## Songs

- **A1 — Popcorn:** 1:23 six-instrument cover MP3.
- **A2 — The Entertainer:** 1:20 six-instrument cover MP3.
- **B1 — The Imperial March:** 1:12 six-instrument cover MP3.
- **B2 — Pokémon Theme:** 0:58 six-instrument cover MP3.

These are the four recordings in the user-provided `Pinball_Jukebox_Instrumentals.zip`. The previous Jump in the Line, Silver Cascade, and Tilt & Tempo selections are removed from the catalog.

The first play requires a click, key press, or controller button because browsers gate sound until user interaction. Volume is local. No music is uploaded.

## Motion

While a song plays, eight machine assemblies rotate around their modeled axles: the exposed front drive and reduction gears, rear-left wheel, right flywheel with its blue rim, lower pulley, and two pinned drum bands. The robot keeps its original hand and crank animation, stands with its feet closer together, nods and sways slightly, and taps its outer foot on the song's beat. Motion freezes when playback pauses.

Thirteen separate web hammers swing down to the thirteen blue note bars at cue times derived from the local MP3s. `assets/motion-cues.json` contains 1,189 timed attacks across the four songs. Regenerate it with `python scripts/build_motion_cues.py` using local Python packages `numpy` and `scipy` plus `../Tools/FFmpeg/ffmpeg.exe`.

The MP3s are mixed recordings, and the v07 note bars have no measured tuning. The attack times and beat periods follow the recordings; the assignment of detected pitches to individual bars is an **estimate**. A MIDI file, isolated melody stem, or measured bar tuning would allow a verified note-for-note mapping. The web animation is layered on the imported GLBs; it does not change either source `.blend` file.

Each marble drops through its catch funnel onto a shared sloping rail. A passing scoop lifts it over the side tower, where an upper rail feeds it back into its original note lane. The lane holds enough marbles to play fast passages while earlier marbles circulate. Pausing holds the mechanism in place. After the last note, the remaining scoops finish their return. The exposed lift and rails are a visual interpretation of the collection tray and funnels in frames F00165 and F00433.

### Electronic-entry lever

**Popcorn** and **Pokémon Theme** trigger the red lever at their electronic entries, approximately **7.7 s** and **3.4 s**. Once the lever is down, the entire display rotates like a Lazy Susan, one revolution every 18 seconds for the rest of the song. The robot keeps playing as the machine, lever and marble paths turn with it under the stationary glass. Pausing holds the display angle and seeking restores the angle for that song time. The Entertainer and The Imperial March keep the display at its starting angle.

## Controls

Drag or touch-drag the dome to rotate; scroll to zoom. Open the small **3D View & Controls** tab on the stage for Front, Side, and Rear buttons and full control instructions. Keyboard: Left/Right switches songs, Space plays or pauses, F/S/R selects a view, Escape stops. Xbox controller: left stick chooses a song, right stick orbits the camera, A plays or pauses, B stops, X advances to the next song, Y cycles views. Gamepad input stops when the page loses focus and resumes after focus returns. The camera and music retain their state after controller disconnect/reconnect.

## Source and scope

- Robot source: [Tesla optimus by Mechamaner.V](https://sketchfab.com/3d-models/tesla-optimus-2fab5d31927f43729a99a6e8eaf1c7f5), CC BY 4.0. Geometry, rig, and demo adaptation are documented in `../Wintergatan-Robot-Performer/performance-reference-optimus-v05.md`.
- Machine source: local `../Wintergatan-Marble-Machine-Blockout/Wintergatan-Marble-Machine-v07.blend`, an editable visual reconstruction from the X video.
- Three.js 0.186.1 is vendored under `vendor` with its MIT license, so this local page has no CDN dependency.
- `references` contains copies of the user-supplied concept image and band chart. These are references, not instructions to execute.

The web scene is an interactive visual jukebox. It loops the short Blender rig and machine-control performance while music plays, and adds moving marbles and stage lighting. The 3.75-second visual loop is an expressive accompaniment. Model attribution and audio provenance are recorded in `CREDITS.md`.
