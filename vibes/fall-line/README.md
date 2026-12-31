# Fall Line

Snowboard lessons in 3D: a refresher for the first day back, and the next steps after it.

```
python3 -m http.server --bind 127.0.0.1 --directory ..     # from here, then open http://127.0.0.1:8000/fall-line/
node --test                                                # simulation, lessons, body, exercises, stored files (33 tests, about 1 s)
node smoke.js [lesson] [mistake] [ride] [powder] [moguls] [jump] [spot] [phone] [offline]     # headless Chromium; also `all`, a picture of every step
```

- **Refresher:** off the lift, stance, heel side slip, toe side slip, falling leaf, a turn onto the toes, a turn onto the heels, linked turns.
- **Level up:** carved turns, short turns on a steep run, rollers, powder, moguls, riding switch, ollie, frontside 180, backside 180.
- Every lesson has three or four steps (what to do, what you feel) and the **usual mistake**, ridden to its end.
- **The board from above** shows which edge is down, the weight on each foot, and in stripes the edge that would catch right now.
- **Spot the mistake:** a ride goes wrong, you say why.
- **Your turn:** the same board is the control. Move the point to tilt the board and to load a foot. Free ride and seven exercises:
  slip and stop, six linked turns, steep and slow, three carved turns, a powder run,
  a mogul run (there the knees bend by themselves, and weight in front helps the legs to turn the board), three small jumps (in the
  air the point turns the body; a landing counts when the board is straight and the weight in the middle).
- **Views:** best view, behind, above, your own eyes; *Balance* draws the line the snow pushes along. Regular or goofy.

Works offline after the first visit. After changing any file of the page, run `node tools/version.mjs`.

## Limits

- No instructor has reviewed the text. It refreshes and prepares; it does not replace a lesson on snow.
- No ice and no other people. Powder and moguls are simple models: deep snow carries, brakes and lets the nose dive, but nothing in it
  makes you fall; a mogul lifts the board and tilts it, but does not push it sideways. Powder is taught for open, patrolled runs only,
  avalanche safety is not covered. Friction, edge hold and the way weight turns the board are tuned by
  hand to behave plausibly. They are not measured, so do not read angles and speeds as targets.
- The body is computed, not recorded from a rider. It balances and its bones keep their length, but it moves more evenly than a person,
  the ankles bend further than stiff boots allow in deep turns, and a fall is only sketched.
- Tested in headless Chromium with software rendering only.

## How it works

1. **The ride** (`ride.js`): the rider tilts the board, shifts weight, bends the legs and turns the upper body. Edge hold grows with
   tilt, a tilted board runs on the circle of its sidecut, the loaded end drops down the hill, and an edge on the downhill side catches.
   In deep snow speed lifts the board, slowness and weight in front let it sink.
2. **A lesson** (`lessons.js`) is a list of such commands with conditions ("until the nose points down"). Good form and mistake go
   through the same simulation; the tests check that the outcome is what the words say.
3. **The body** (`rider.js`): the push of the snow gives the line on which the centre of the body must lie. Feet stay in the bindings;
   hips, knees and back follow. `rig.js` turns that into 62 bones.
4. **The picture** (`stage.js`): the track is as wide as the edge sweeps, a line for a carve and a road for a skid.
   In powder it is a trench with walls, as deep as the board has sunk.
5. **The clothes** (`tools/make_suit.mjs`) are grown around the body once and stored in `data/suit.*`.

## Sources

- Body: MakeHuman (CC0), built by `../tatame/tools/make_body.py`. Clothes, board, trees and hill are made here.
- three.js: MIT, loaded from unpkg. Overpass: SIL Open Font License (`font/OFL.txt`).
