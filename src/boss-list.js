import * as THREE from 'three';
import { Serpent, Kraken, StarEater } from './bosses.js';
import { CometDragon, CrystalSpider, ZapJelly, MeteorGolem, GhostWhale, RobotShark } from './bosses2.js';
import { emojiOk } from './fx.js';

// The jellyfish emoji is new; fall back on older iPads that can't draw it.
const JELLY = emojiOk('🪼') ? '🪼' : '⚡';

// Index 8 (Star Eater) is the final boss: it opens after the other 8 are beaten.
export const FINAL = 8;
export const BOSSES = [Serpent, Kraken, CometDragon, CrystalSpider, ZapJelly, MeteorGolem, GhostWhale, RobotShark, StarEater];
export const BOSS_INFO = [
  { name: 'Void Serpent', emoji: '🐍', hue: 0.55, tint: new THREE.Color(0.75, 0.9, 1.15), intro: 'The Void Serpent! Blast it with your powers!' },
  { name: 'Nebula Kraken', emoji: '🦑', hue: 0.85, tint: new THREE.Color(1.15, 0.8, 1.05), intro: 'The Nebula Kraken! Watch out for its tentacles!' },
  { name: 'Comet Dragon', emoji: '🐉', hue: 0.06, tint: new THREE.Color(1.2, 0.85, 0.7), intro: 'The Comet Dragon! It breathes fire, so stay out of the flames!' },
  { name: 'Crystal Spider', emoji: '🕷️', hue: 0.5, tint: new THREE.Color(0.8, 1.0, 1.2), intro: 'The Crystal Spider! Watch out for its sticky webs!' },
  { name: 'Zap Jellyfish', emoji: JELLY, hue: 0.62, tint: new THREE.Color(0.8, 1.05, 1.2), intro: 'The Zap Jellyfish! Fly through the gaps in its zappy rings!' },
  { name: 'Meteor Golem', emoji: '🪨', hue: 0.08, tint: new THREE.Color(1.2, 0.8, 0.65), intro: 'The Meteor Golem! When it smashes, fly through the gap!' },
  { name: 'Ghost Whale', emoji: '🐋', hue: 0.58, tint: new THREE.Color(0.8, 0.95, 1.25), intro: 'The Ghost Whale! Spooky! Pop its little ghosts!' },
  { name: 'Robot Moon Shark', emoji: '🦈', hue: 0.95, tint: new THREE.Color(0.9, 1.0, 1.1), intro: 'The Robot Moon Shark! It shoots lasers, so keep moving!' },
  { name: 'Star Eater', emoji: '👁️', hue: 0.98, tint: new THREE.Color(1.2, 0.75, 0.75), intro: 'The Star Eater! It ate all the stars. Let\'s stop it for good!' },
];
export const makeBoss = (i, A) => (i === 4 ? new ZapJelly(A, JELLY) : new BOSSES[i](A));
