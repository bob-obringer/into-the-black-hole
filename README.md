# Lion & Coyote: Into the Black Hole 🦁🐺🕳️

**Play it:** https://bob-obringer.github.io/into-the-black-hole/

A 3D space adventure made for Nolan (age 6). The **Lion** and the **Coyote** are constellation spirits made of stars.
A black hole is gobbling up the galaxy's stars, and they have to fly into it and stop the monsters inside.

Pick who you are on the title screen. The other one is your buddy (the computer flies it), or a second player can jump in at any time.

## Chapter 1: The trip to the black hole

- 🌈 Fly through the **rainbow rings** to zoom faster. Some rings wiggle, and there's a rainbow tunnel.
- 💎 Grab the **star gems**. They charge up the team super.
- 🫧 **Shadow bubbles** have gems trapped inside. Blast them before they bump you.
- 🕳️ Fly through the giant gate and… into the black hole!

## Chapter 2: Inside the black hole

Three boss battles, each with its own tricks:

1. 🐍 **Void Serpent**: a giant eel of dark light. It spits comets and charges at you.
2. 🦑 **Nebula Kraken**: its tentacles slam down on the red lines, and later it spins them around (fly to the edge!).
3. 👁️ **Star Eater**: covered in eyes. Laser eyes, star bursts, and it tries to suck you into its mouth.

Little **shadow wisps** show up too. Pop them for gems.

## Powers

- 🦁 **Star Roar**: the lion roars golden rings that hit everything in front and knock away enemy shots.
- 🐺 **Howl Blast**: the coyote fires fast homing star darts.
- 🫧 **Bubble shield**: blocks attacks for a few seconds.
- ⭐ **Team-up super**: fill the meter with gems, then the two heroes merge into the winged **Star Beast** with a rainbow mega-beam.

There's no game over. Getting hit just drops a few gems you can grab back. Instructions are read out loud.
Progress saves after each boss, and the ▶ button with the boss picture on the title screen continues from there.

## Controls

| | Player 1 | Player 2 (press Enter to join) | Touch (iPad) |
|---|---|---|---|
| Fly | W A S D (or arrows when alone) | Arrow keys | Drag on the left side |
| Blast (hold) | Space | Enter | ✨ button (or tap the right side) |
| Shield | E | Right Shift | 🫧 button |
| Super | Q | / | ⭐ button |

Game controllers work too. Esc or P pauses.

## Run it locally

```bash
npm install
npm run dev
```

Open the "Network" address it prints (e.g. `http://192.168.x.x:5173`) in Safari on the iPad (same Wi-Fi).
Share → **Add to Home Screen** makes it fullscreen like a real app.

Every push to `main` rebuilds and redeploys the site with GitHub Actions.

## Where things live

- `src/main.js`: game flow (title → chapter 1 → warp → bosses → ending)
- `src/chapter1.js`: the space course (rings, gems, bubbles, the gate)
- `src/arena.js`: the battle arena, enemy shots, shadow wisps, camera
- `src/bosses.js`: the three bosses and their attacks
- `src/constellations.js`: the star-drawn lion and coyote
- `src/sky.js`, `src/blackhole.js`, `src/render.js`: aurora sky, black hole, lensing and glow
- `src/audio.js`, `src/voice.js`: music and sounds (all made in code) and spoken instructions
