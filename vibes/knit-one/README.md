# Knit One

Learn to knit, from the slip knot to the first scarf, with yarn you can look at from every side.

```
python3 -m http.server --bind 127.0.0.1 --directory ..     # from here, then open http://127.0.0.1:8000/knit-one/
node --test                                                # yarn, stitches, patterns, stored files (18 tests, about 3 s)
node smoke.js [learn] [drag] [swatch] [mistakes] [scarf] [lefty] [phone] [offline]     # headless Chromium
```

- **Lessons:** slip knot, cast on, knit, turn, purl, read your knitting, bind off. Each step repeats until you go on, with the
  usual mistake next to it. Look from the front, from above, from the side or from behind.
- **Do it yourself** (cast on, knit, purl, bind off): drag the needle tip, or the yarn, along its way. Arrow keys work too.
- **Your swatch:** knit or purl stitch by stitch and see the fabric that makes. Six patterns say what comes next; a stitch that
  is off is pointed out, and you can keep it to see what it does.
- **Find the mistake:** a dropped, twisted, purled, doubled or extra stitch hides in the fabric. Tap it and read how to put it right.
- **Your first scarf:** size and gauge give the stitches and rows, then it counts rows and keeps the screen on.
- Left-handed view (everything mirrored, words too), steps read aloud, one or two yarn colours.

Works offline after the first visit. After changing any file of the page, run `node tools/version.mjs`.

## Limits

- No hands are shown, so how to hold yarn and needles has to come from a person or a video.
- One way of doing things: yarn in the right hand (English), knitted cast-on, plain bind-off. The new loop of the cast-on moves
  over tip to tip, without the half twist many knitters give it.
- The loops are looser and the yarn thinner than in real knitting, so that you can see between them. Fabric does not curl or
  pull together: that rib stretches and stockinette rolls is only said, not shown.
- When knit changes to purl or back, neighbouring strands are squeezed into each other for a moment beside the needle.
- No knitting teacher has reviewed the text. Tested in headless Chromium with software rendering only.

## How it works

1. **Fabric** (`fabric.js`): a stitch is a loop that knows which loop it was pulled through and to which side. That gives its shape;
   Vs, bumps, ribs, ladders and holes follow from it. The curve comes from a search for one where no strands touch.
2. **Movements** (`motion.js`): a few key positions for needles and yarn. In between, `yarn.js` pushes the yarn out of the needles
   and out of itself, and the fabric bends along with the needles. About 8 ms a frame.
3. **Turning the work** shows the same loops from behind, so a knit stitch made there is a purl from the front without a special case.
4. `stage.js` draws it, `lessons.js` holds the words.

## Sources

three.js: MIT, loaded from unpkg. Gabarito and Atkinson Hyperlegible: SIL Open Font License (`font/OFL.txt`). "In through the
front door" is a traditional rhyme.
