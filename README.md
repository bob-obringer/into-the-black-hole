# Lion & Coyote: Into the Black Hole 🦁🐺🕳️

**Play it:** https://bob-obringer.github.io/into-the-black-hole/

A 3D space adventure made for Nolan (age 6). The **Lion** and the **Coyote** are constellation spirits made of stars.
A black hole is gobbling up the galaxy's stars, and they have to fly into it and stop the monsters inside.

Pick who you are on the title screen: the Lion or the Coyote.

## Chapter 1: The trip to the black hole

- 🌈 Fly through the **rainbow rings** to zoom faster. Some rings wiggle, and there's a rainbow tunnel.
- 💎 Grab the **star gems**. They charge up your super.
- 🫧 **Shadow bubbles** have gems trapped inside. Blast them before they bump you.
- 🕳️ Fly through the giant gate and… into the black hole!

## Chapter 2: The monster map

Inside the black hole is a map with **8 monster portals**. Fly into one (or tap it) to fight that monster,
in any order. Beat one and its portal turns gold with a ⭐. When all 8 have stars, the **Star Eater**'s portal opens in the middle.

| | Monster | Watch out for |
|---|---|---|
| 🐍 | Void Serpent | comets, charging at you |
| 🦑 | Nebula Kraken | tentacle slams on red lines, spinning tentacles |
| 🐉 | Comet Dragon | fire breath, swooping down, falling fireballs |
| 🕷️ | Crystal Spider | sticky webs (slow you down), jumping on red circles, crystal spikes |
| 🪼 | Zap Jellyfish | zap rings (fly through the gap!), lightning circles, zap balls |
| 🪨 | Meteor Golem | thrown meteors, big smash rings with a gap, meteor showers |
| 🐋 | Ghost Whale | song waves with gaps, little ghosts, gulping dives |
| 🦈 | Robot Moon Shark | fin lasers, charging, homing torpedoes |
| 👁️ | **Star Eater** (final) | laser eyes, star bursts, sucking you into its mouth |

Little **shadow wisps** show up too. Pop them for gems.

## Powers

- 🦁 **Star Roar**: the lion roars golden rings that hit everything in front and knock away enemy shots.
- 🐺 **Howl Blast**: the coyote fires fast homing star darts.
- 🫧 **Bubble shield**: blocks attacks (and webs) for a few seconds.
- ⭐ **Super**: fill the meter with gems, then you turn into the winged **Star Beast** with a rainbow mega-beam.

There's no game over. Getting hit just drops a few gems you can grab back. Instructions are read out loud.
The map and its gold stars are saved; **▶ 🗺️** on the title screen goes straight back to it.

## Controls

| | Keyboard | Touch (iPad) |
|---|---|---|
| Fly | W A S D or arrow keys | Drag on the left side |
| Blast (hold) | Space or Enter | ✨ button (or tap the right side) |
| Shield | E or Shift | 🫧 button |
| Super | Q | ⭐ button |
| Pick a monster | fly into its portal | tap its portal |

A game controller works too. Esc or P pauses.

## Run it locally

```bash
npm install
npm run dev
```

Open the "Network" address it prints (e.g. `http://192.168.x.x:5173`) in Safari on the iPad (same Wi-Fi).
Share → **Add to Home Screen** makes it fullscreen like a real app.

Every push to `main` rebuilds and redeploys the site with GitHub Actions.

## Where things live

- `src/main.js`: game flow (title → chapter 1 → warp → monster map ⇄ bosses → ending) and saving
- `src/chapter1.js`: the space course (rings, gems, bubbles, the gate)
- `src/arena.js`: the monster map, the battle arena, enemy shots and hazards, shadow wisps, camera
- `src/bosses.js`: Void Serpent, Nebula Kraken, Star Eater
- `src/bosses2.js`: Comet Dragon, Crystal Spider, Zap Jellyfish, Meteor Golem, Ghost Whale, Robot Moon Shark
- `src/boss-list.js`: the 9 bosses in map order, names, colors and intro lines
- `src/constellations.js`: the star-drawn lion and coyote
- `src/team.js`: your hero, gems and the Star Beast super
- `src/sky.js`, `src/blackhole.js`, `src/render.js`: aurora sky, black hole, lensing and glow
- `src/audio.js`, `src/voice.js`: music and sounds (all made in code) and spoken instructions
