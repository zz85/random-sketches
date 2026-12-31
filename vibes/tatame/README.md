# Tatame

Brazilian jiu-jitsu for a beginner: 18 techniques in short steps, shown by two realistic 3D athletes
who hold, sweep and choke each other. You are the one in blue.

```
python3 -m http.server --bind 127.0.0.1            # from here, then open http://127.0.0.1:8000/
node --test                                        # lessons, poses, clocks, stored files (10 tests)
node smoke.js [desk] [views] [round] [phone] [offline]   # headless Chromium (`phone`: three sizes, one on its side); also `face`, and `all` for every step
```

- **Steps:** each one plays, stops at its end and repeats. It says what to do and the usual mistake. The parts
  of the body that matter are lit in yellow, and an arrow shows the way one of them moves.
- **Views:** drag to walk around them. *Your eyes* looks out of your own head, *See through him* makes your
  partner glass, *Other side* mirrors the technique, *Read aloud* speaks the step.
- **On a phone:** the text sits under the athletes, or beside them when the phone is on its side.
- **Roll one round:** a round from standing to tap that stops twelve times to ask what comes next.
- **The belt** gets stripes for finished lessons, and turns blue after all of them and a round with no mistakes.
  Progress stays in the browser.

**Offline:** the first visit stores everything (about 4 MB with three.js), and the list of lessons says when that is done.
After that it opens without a connection, and it can be installed as an app. Read aloud needs a voice on the device.

After changing any file of the page, run `node tools/version.mjs`: it writes a new version into `sw.js`, and browsers
fetch the new set. Without it, visitors keep the old one; `node --test` fails until it is done.

## Limits

- It shows shapes and their order. It does not replace a coach: no pressure, no timing, no resistance.
- The motion comes from a map of stick figures, not from motion capture. The two bodies overlap by up to
  5 cm in places (measured on the spheres described below), and grips are open hands on a sleeve or wrist.
- The armbar stops before the arm is stretched; the last bit is in the text only.
- No coach has reviewed the text.
- Tested in headless Chromium with software rendering only. Slow devices lose the soft shadows in corners.

## How it works

1. **Positions.** [GrappleMap](https://github.com/Eelis/GrappleMap) describes 601 positions and 1485 transitions
   of two players as 23 joints each. `tools/chains.json` lists the walks through it that the lessons use.
2. **Bodies.** `tools/make_body.py` makes the athlete from MakeHuman's base mesh, cuts a rash guard and shorts
   out of the skin, and puts 254 spheres inside to stand in for the body.
3. **Motion.** `tools/make_motion.py` solves all poses of a walk at once (Adam, in PyTorch). Both skeletons follow
   the stick figures and keep the places where they touch, within the limits of real joints, outside of each
   other, above the mat, and smoothly. Joints end up 6 to 7 cm from the stick figures on average.
4. **On the page.** `motion.js` blends the poses, `stage.js` skins the bodies with dual quaternions so that twisted
   arms keep their width, `lessons.js` holds the text, cameras and highlights. The data is 2 MB.

To rebuild (needs numpy, scipy, pillow, torch):

```
python tools/make_body.py <makehuman checkout> <unpacked system assets> <work folder>
python tools/make_motion.py <GrappleMap.txt> <work folder> [chain ...]
python tools/make_motion.py x <work folder> pack
```

## Sources

- GrappleMap by Eelis: public domain.
- MakeHuman base mesh, targets, rig, skins, eyes and eyebrows: CC0.
- three.js: MIT, loaded from unpkg.
- Barlow and Barlow Semi Condensed: SIL Open Font License (`font/OFL.txt`).
- [talktofit-3d-exercises](https://github.com/cihataykas/talktofit-3d-exercises) gave the idea of steps with a right
  and a wrong form. None of its models or clips are used: they are solo gym exercises.
