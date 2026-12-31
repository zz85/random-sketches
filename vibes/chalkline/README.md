# Chalkline

Learn to see a boulder problem before you climb it. A realistic 3D climber shows techniques, tries out your plan for a
problem, and finds a way up a photo of your own wall.

```
python3 -m http.server --bind 127.0.0.1 --directory ..     # from here, then open http://127.0.0.1:8000/chalkline/
node --test                                                # physics, techniques, problems, stored files (23 tests, about 35 s)
node smoke.js [moves] [route] [mine] [photo] [phone] [offline]     # headless Chromium; also `all`, a picture of every technique
```

- **Techniques:** 11 of them, each the usual way and an easier way on the same holds, with the effort of the hand for both:
  long arms, hips to the wall, hip in, drop knee, flag, back flag, rock over, slab footwork, side pull, undercling, heel hook.
  Each says what to look for from the ground.
- **Read a problem:** five problems. The wall is empty: choose a hand or foot, tap the hold it goes to, plan to the top, and
  only then *Climb it*. The climber follows your plan and comes off where it fails, with the reason. *Show me a way*
  searches for a sequence; *Show the body* puts the climber on the wall while you plan.
- **Your own wall:** choose a photo and it finds the holds and sorts them by colour. Tap your problem's colour and it takes those
  holds and guesses start and top. Correct what is wrong, set how far the wall leans and which way each hold faces, then
  plan it or let the solver look. The photo stays in the browser.
- **Views:** from behind, from the side (how far are the hips out?), from your own eyes. *Weight* shows how much every hand
  and foot carries, and a line from the centre of the body to the floor.
- **Your height** changes what is in reach, and with it the way up. In the techniques the holds are set for your height.

Works offline after the first visit. After changing any file of the page, run `node tools/version.mjs`.

## Limits

- It never jumps or swings: every position has to hold still. A dynamic move shows up as "too far".
- The strength of hands and the grip of holds are estimates, not measurements. Compare two ways with the percentages; do not
  read them as facts about you.
- Finding holds (`detect.js`) compares each spot with the colour of the wall around it; there is no trained model. It takes
  some people, ropes and shadows for holds, and misses holds at the edge of the photo and ones the colour of the wall. Mixed
  light can put one hold under another colour. Grip and direction are guesses.
- Flat walls only: no corners, roofs' edges or volumes. Photos are not straightened, so take them straight on.
- Bodies differ in height only, not in arm length, strength or how far the hips open.
- No coach has reviewed the text. A drop knee and a heel hook load the knee: go gently.
- Tested in headless Chromium with software rendering only.

## How it works

1. **A pose** (`body.js`) is 19 numbers: hips, trunk, where knees and elbows point, where a free foot hangs. Hands and feet are
   given by the holds; arms and legs follow from them.
2. **The forces** (`solve.js`): each hold can push or pull only in some directions (`holds.js`). A small non-negative least
   squares problem finds the least effort that carries the weight without turning the body. A bent arm costs extra.
3. **The solver** changes the 19 numbers until effort, reach, joints and wall agree (BFGS, about 5 ms for a pose). Flags,
   turned hips and high feet come out of this; nobody drew them. In the lessons a hint says which form to try.
4. **The way up** (`plan.js`) is an A* search over stances. A move counts twice: letting go, and arriving with three limbs on.
   It takes 4 to 6 s for the problems here, in a worker.
5. **On the page**, `rig.js` turns a pose into 71 bones and `stage.js` draws it.

## Sources

- Body: MakeHuman (CC0), built by `../tatame/tools/make_body.py`; the shoes and vest are made in `stage.js`.
- three.js: MIT, loaded from unpkg. Barlow: SIL Open Font License (`font/OFL.txt`).
- [talktofit-3d-exercises](https://github.com/cihataykas/talktofit-3d-exercises) gave the idea of a right and a wrong form side
  by side. Its page lists gym exercises and no climbing, so none of its files are used.
