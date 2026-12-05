# Astro-Matic Jukebox

A local, full-screen jukebox built from the editable Wintergatan Marble Machine v07 and Optimus performer v03. The glass dome, burgundy enamel, nickel grille, and feet share a single studio-style cabinet image. The robot and machine render live inside the dome. The four song selectors and playback controls fit into the cabinet. Open **3D View & Controls** for the camera views and input guide. The cabinet generation prompt is in `references/cabinet-art-direction.md`.

## Start

From this folder run `python serve.py`. Open the URL printed in the terminal (normally `http://127.0.0.1:8766/`). If that port belongs to another project, the launcher selects the next free port and writes it to `runtime.json`. No build step, paid service, or internet connection is required.

## Songs

- **A1 — Popcorn:** 1:23 six-instrument cover. The marble machine and its operator share a burgundy, brass-trimmed turntable sized for the glass dome.
- **A2 — Foggy Mountain Breakdown:** 2:42 recording credited to Lester Flatt and Earl Scruggs. Each boot pulls a cable through a rear guide to a lever on the drum axle.
- **B1 — Linus and Lucy:** Louie and the Yorkie shuffle at center stage to the 0:50 piano, upright bass and guitar arrangement from *A Charlie Brown Christmas*.
- **B2 — Sing, Sing, Sing.** Five robots trade places, tap and sweep to Benny Goodman and His Orchestra’s complete 1937 recording (8:41). Their first overhead broom smash lands at 1:00.13.

A1 uses a recording from the user-provided `Pinball_Jukebox_Instrumentals.zip`. B1 switches the dome to a three-robot stage. Its editable Blender scenes are in `models/`. The 1.3-second [reference GIF](https://x.com/i/status/2031911938620342406) supplied the three roles and stage arrangement. The local musical arrangement supplies the timing. To rebuild it, run `python scripts/build_christmas_score.py` and then run Blender in background mode with `--python scripts/build_christmas_players.py`.

B2 adapts its sweeping phrases, overhead strike and closing lineup from [STOMP London’s “Brooms”](https://www.youtube.com/watch?v=qxAYTWJ7g8k). Edit the poses in `models/entertainer-brooms.blend`, or regenerate the GLB with Blender in background mode using `--python scripts/build_entertainer_brooms.py`. Run `python scripts/build_goodman_sync.py` to rebuild the timing map from the local Goodman MP3 and the baked choreography cues. The player uses the recording’s clock to follow the changing tempo and joins repeated phrases when the dancers return to matching stage positions.

B2 uses separate clocks for walking and striking. The walking poses move smoothly between phrase marks. Each entry in `assets/goodman-sync.json`’s `knots` contains the song time, a five-bit dancer mask and the broom lift in model units. A zero mask marks a pulse with no additional strike. The dancers plant their brushes for 95 ms, with solo answers on tight fills and overhead lifts before the big ensemble hits. **3D View & Controls → Broom delay** adjusts the picture for the listener’s sound output. It starts at 45 ms and remembers adjustments in the current browser.

The dogs have separate editable dance rigs in `models/christmas-louie.blend` and `models/christmas-yorkie.blend`. To rebuild their GLBs, run Blender in background mode with `--python scripts/build_dancing_dogs.py -- <path-to-Jukebox_Dog_3D_Reference_Pack.zip>`. The script uses the supplied turnarounds for their coats and the B1 score for the choreography.

The first play requires a click, key press, or controller button because browsers gate sound until user interaction. Volume is local. No music is uploaded.

The A2 and B1 musicians share articulated thumb and finger rigs. Run `node scripts/check_musician_contacts.mjs` to check the exported fingertip geometry against the strings and keys, check the forearms and piano bench, and measure the cable endpoints throughout A2.

## Motion

During Popcorn, eight machine assemblies rotate around their modeled axles, including the exposed front drive and reduction gears, rear-left wheel, right flywheel with its blue rim, lower pulley, and two pinned drum bands. The operator leans with the crank and taps its outer foot on the beat. Its head turns from the song wheels toward the audience at phrase starts. Motion freezes when playback pauses.

Thirteen separate web hammers swing down to the thirteen blue note bars at cue times derived from the local MP3s. `assets/motion-cues.json` contains 1,189 timed attacks across the four songs. Regenerate it with `python scripts/build_motion_cues.py` using local Python packages `numpy` and `scipy` plus `../Tools/FFmpeg/ffmpeg.exe`.

The MP3s are mixed recordings, and the v07 note bars have no measured tuning. The attack times and beat periods follow the recordings; the assignment of detected pitches to individual bars is an **estimate**. A MIDI file, isolated melody stem, or measured bar tuning would allow a verified note-for-note mapping. The web animation is layered on the imported GLBs; it does not change either source `.blend` file.

Each marble drops through its catch funnel onto a shared sloping rail. A passing scoop lifts it over the side tower, where an upper rail feeds it back into its original note lane. The lane holds enough marbles to play fast passages while earlier marbles circulate. Pausing holds the mechanism in place. After the last note, the remaining scoops finish their return. The exposed lift and rails are a visual interpretation of the collection tray and funnels in frames F00165 and F00433.

### Electronic-entry lever

At approximately **7.7 s** in **Popcorn**, the robot pulls the red ball through a fixed arc on a bracket attached to the machine. The turntable swings about 34 degrees each way over 18 seconds. The right hand turns the chest-height crank once every two beats. A roller chain drives the lower pulley, and an inboard belt reduces the flywheel speed three to one at the shared song-wheel shaft. Per eight-beat phrase the crank makes four turns, the flywheel makes three, and the two pinned song wheels each make one. The left hand holds the clutch throughout and nudges it at phrase starts. The hammers recoil, the struck bars vibrate briefly, and the operator taps its heel with the toe planted. The mechanism and platter follow the audio clock through pauses and seeks.

## Controls

A2 follows the banjo player through traveling steps and pivots timed to the recording. Drag, zoom or use the right stick to take manual control. The editable scene is in `models/foggy-banjo.blend`. To rebuild it, run `python scripts/build_foggy_cues.py` and run Blender with `--python scripts/build_foggy_player.py`. The picking and dance cues are estimated from the mixed recording.

Drag or touch-drag the dome to rotate; scroll to zoom. Open the small **3D View & Controls** tab on the stage for Front, Side, and Rear buttons and full control instructions. Keyboard: Left/Right switches songs, Space plays or pauses, F/S/R selects a view, Escape stops. Xbox controller: left stick chooses a song, right stick orbits the camera, A plays or pauses, B stops, X advances to the next song, Y cycles views. Gamepad input stops when the page loses focus and resumes after focus returns. The camera and music retain their state after controller disconnect/reconnect.

## Source and scope

- Robot source: [Tesla optimus by Mechamaner.V](https://sketchfab.com/3d-models/tesla-optimus-2fab5d31927f43729a99a6e8eaf1c7f5), CC BY 4.0. Geometry, rig, and demo adaptation are documented in `../Wintergatan-Robot-Performer/performance-reference-optimus-v05.md`.
- Machine source: local `../Wintergatan-Marble-Machine-Blockout/Wintergatan-Marble-Machine-v07.blend`, an editable visual reconstruction from the X video.
- Three.js 0.186.1 is vendored under `vendor` with its MIT license, so this local page has no CDN dependency.
- `references` contains copies of the user-supplied concept image and band chart. These are references, not instructions to execute.

The web scene is an interactive visual jukebox. It loops the short Blender rig and machine-control performance while music plays, and adds moving marbles and stage lighting. The 3.75-second visual loop is an expressive accompaniment. Model attribution and audio provenance are recorded in `CREDITS.md`.
