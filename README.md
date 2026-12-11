# Stickman Kit

## ▶ [Open the Sandbox](https://yahahahau.github.io/Stickman-Kit/)

**https://yahahahau.github.io/Stickman-Kit/**

Ready-made stickman characters for HTML5 canvas games: classic solid-head stickman look, procedural animation, any size, 20 hats, faces, verlet ragdolls, explosions, color splatter, and a full sound set with meme screams.

Extracted from **Stickman Bomb** so new games can reuse the same look and feel.

## Sandbox

The page above is a playground for testing everything in the kit:

- **Tools bar** (what a tap / click on the world does): Grab & throw, Bomb, Mini bomb, Spawn, Push, Ragdoll, Ragdoll body, Freeze, Kill, Grow, Shrink, Paint, Confetti
- **Character tab**: hat, face, color (eyes and mouth switch to a contrasting color automatically), size from 0.4x to 2.5x, hold bomb, shield, boost, speech bubble, take control of any stickman
- **Animate tab**: play any animation on the selected stickman (sneak, walk, jump, double jump, dash, push, stun, dance, scared, land squash, ragdoll, freeze, kill), everyone at once (dance, ragdoll, freeze, sneak), drop ragdoll bodies, bot AI on/off, slow motion, pause and step one frame
- **World tab**: gravity, run speed, jump, push power, blast radius, add/remove bots, clean up, zoom, splatter / labels / screen shake toggles, show ragdoll joints (red = moving, blue = asleep)
- **Sound tab**: play every sound group and each meme scream, volume, mute

Keyboard: arrows / A D move, Space / W jump, hold S / Down / C to sneak, Shift dash, J push, P pause, Tab menu, mouse wheel zoom.

## What's inside

| Part | What it does |
|---|---|
| `Stickman` | Solid-head stickman (head is the body color, eyes/mouth auto-contrast) at any size, with idle / run / jump / fall / dash / push / stun / dance / holding-bomb animation, squash & stretch, blinking, speed lines, shield bubble |
| Hats | 20 hats (`StickmanKit.HATS`), some animated (propeller, halo, antenna, flower) |
| Faces | `normal`, `cool`, `dumb`, `coward`, `clown`, `shy` (+ automatic scared / stunned / X-X faces) |
| Sneak | Cartoon tiptoe walk: crouched, knees lifted high, sneaky hands up, shifty eyes, 42% speed, silent landings |
| Ragdoll | 11-point verlet rig with joint angle limits (knees and elbows bend one way only, hips, neck), floor contact solved inside the constraint loop, friction, and sleeping bodies. Live ragdolls have muscles that wake up and stand the character back up. Dead bodies become limp corpses that explosions can throw again |
| Heads | Detached heads bounce around and can be kicked by running into them |
| Ice | Freeze a character into a tumbling ice block others can stand on |
| Effects | Explosion (flash, shock rings, fireballs, embers, scorch mark), dust puffs, sparks, confetti, color splatter that leaves stains on the ground (stains ride moving platforms) |
| `Audio` | 23 sound groups / 43 files, random pick without quick repeats, pitch variation for voices, distance fade, synth fallbacks, meme screams with a shared cooldown |
| `Scene` | Platforms (one-way, solid, moving), fixed 60 Hz physics, double jump, coyote time, dash, push, kill zone |
| `Camera` | Smooth follow, zoom, screen shake, screen-to-world |
| `Input` | Keyboard + touch buttons in one place |
| `fitCanvas` | Keeps the canvas sharp at any window size / aspect ratio (works in iframes and Rezona) |

No dependencies. One file: `stickman-kit.js` (~65 KB unminified).

## Quick start

Copy `stickman-kit.js` and the `snd/` folder into your game.

```html
<canvas id="c"></canvas>
<script src="stickman-kit.js"></script>
<script>
const SK = StickmanKit;
const cv = document.getElementById('c'), ctx = cv.getContext('2d');

const audio = new SK.Audio({ base: 'snd/' });
const input = new SK.Input({ onFirstInput: () => audio.unlock() }); // browsers need a tap before sound
const cam = new SK.Camera({ zoom: 1 });
let view = SK.fitCanvas(cv, { onResize: v => (view = v) });

const scene = new SK.Scene({
  width: 2000,
  audio,
  platforms: [
    { x: 0, y: 600, w: 2000, h: 400, solid: true },          // ground
    { x: 400, y: 460, w: 180 },                               // one-way plank
    { x: 800, y: 420, w: 160, move: { dx: 120, speed: 1 } },  // moving plank
  ],
});

const me = scene.add({ x: 200, y: 600, player: true, name: 'YOU', color: '#ffe14d', hat: 'crown' });
scene.add({ x: 500, y: 600, hat: 'wizard', face: 'dumb' });

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  input.apply(me);            // keyboard / touch -> me.input
  scene.update(dt);           // physics, ragdolls, effects (fixed 60 Hz inside)
  cam.follow(me.x, me.y, dt);
  audio.listenerX = cam.x;    // far-away sounds get quieter

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#141a44'; ctx.fillRect(0, 0, cv.width, cv.height);
  cam.apply(ctx, view.w, view.h, view.dpr, scene.shake);
  scene.drawPlatforms(ctx);   // or draw your own level art
  scene.draw(ctx);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
</script>
```

## Controls (default `Input`)

| Action | Keyboard | Touch |
|---|---|---|
| Move | Arrow keys / A D | `input.bind(el, 'left' / 'right')` |
| Jump (double jump in air) | Up / W / Space | `input.bind(el, 'jump')` |
| Dash | Shift / K | `input.bind(el, 'dash')` |
| Push | J / E | `input.bind(el, 'push')` |
| Sneak | hold S / Down / C | `input.bind(el, 'sneak')` (tap to toggle) |

For bots, write to `stick.input` directly: `{ dir: -1 | 0 | 1, jump, dash, push, sneak }`. One-shot buttons are cleared after each physics step.

## API

### Stickman

```js
const s = scene.add({ x, y, color, hat, face, name, player, showName });
s.hat = 'pirate';           // any of StickmanKit.HATS
s.mood = 'cool';            // face style, any of StickmanKit.FACES
s.size = 1.5;               // 0.4 .. 2.5: body, hitbox, ragdoll and push strength all scale
s.eyes = '#ff0000';         // force eye/mouth color (default: auto contrast with s.color)
s.held = true;              // pause physics while you drag it yourself
s.speed = 1.2;              // run speed multiplier
s.jumpPower = 1.1;
s.say('hello!', 1.5);       // speech bubble
s.ragdoll(1.2, 300, -400);  // knocked down for 1.2 s, gets back up
s.freeze(4, fromX);         // ice block, pushed away from fromX
s.kill(vx, vy);             // ragdoll corpse + flying head + splatter + scream
s.bomb = { fuse: 8, max: 8 };  // holds a bomb with a countdown ring (you count down fuse yourself)
s.shield = 5;               // bubble shield for 5 s (blocks one push / blast)
s.boost = 3;                // faster + speed lines for 3 s
s.dance = 2;                // dance for 2 s
s.scared = 1;               // scared face for 1 s
```

### Scene

```js
scene.shove(victim, vx, vy, attacker);   // push with ragdoll, splatter, sounds
scene.explode(x, y, { radius: 170, killRadius: 45, power: 900, kill: true }); // returns killed characters
scene.boomFx(x, y, big);                 // explosion visuals only
scene.addBody(x, y, { color, size, vx, vy, hat, life }); // limp ragdoll prop
scene.splat(x, y, color, count, dir);    // color drops -> stains
scene.puff(x, y, n); scene.sparks(x, y, n, color); scene.confetti(x, y, n);
scene.onDeath = (stick, info) => {};     // info.fell / info.boom
scene.splatter = false;                  // turn color splatter + stains off
scene.killY = 1400;                      // falling below this kills
```

Physics tuning: `new SK.Scene({ physics: { gravity: 2100, jump: -760, run: 300, dashSpeed: 820, pushPower: 520, sneakSpeed: 0.42 } })`.

Joint limits live in `StickmanKit.ragdoll.joints` (`[parent, joint, [children], min, max, rest]`, radians, for a body facing right) if you want stiffer or looser bodies.

Repeatable results (replays, multiplayer sync): `new SK.Scene({ random: SK.rng(12345) })` and call `scene.step(1/60)` from your own fixed loop.

### Audio

```js
audio.unlock();                       // call from a tap / key press
audio.play('hurt', { vol: 0.7, x, rate: 1, gap: 0.05, delay: 0 });
audio.jump(x, isDoubleJump, loud); audio.land(x); audio.dash(x); audio.die(x);
audio.hurt(x); audio.slap(x); audio.boom(x, near); audio.mini(x); audio.tick(x, fuseLeft);
audio.spring(x); audio.splat(x); audio.freeze(); audio.item(); audio.win(); audio.lose();
audio.meme('mfah', { x, chance: 0.5, cooldown: 2.5 }); // 'mfade' | 'mfah' | 'mlong' | 'mshort'
audio.volume = 0.8; audio.muted = true; audio.memes = false;
```

Sound groups (see `StickmanKit.SOUNDS`): tick, boom, pass, jump, land, dash, spring, splat, win, bass, die, hurt, fall, grunt, scream, whistle, ping, freeze, slap, mfade, mfah, mlong, mshort. Add your own: `new SK.Audio({ sounds: { ...SK.SOUNDS, coin: ['coin.mp3'] } })`.

### Drawing without a Scene

```js
SK.drawStickman(ctx, stick, timeSeconds);  // any object with Stickman fields
SK.drawHat(ctx, 'crown', '#ffe14d', time); // origin at the feet
SK.drawLabels(ctx, stick);
SK.inkFor('#1b1b24');                      // contrasting eye color for a body color -> '#ffffff'
```

## Embedding (Rezona / iframe)

The demo fills any window and adapts to tall, short, portrait or landscape frames. Embed with:

```html
<iframe src="https://yahahahau.github.io/Stickman-Kit/" style="width:100%;height:100%;border:0"
        allow="fullscreen; autoplay"></iframe>
```

## Deploy

GitHub Pages: Settings > Pages > Deploy from branch > `main` / `(root)`. `.nojekyll` is included.

## Credits

Made by **Nooby4**. Code extracted from Stickman Bomb.
