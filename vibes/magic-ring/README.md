# Magic Ring

Design a crochet toy or a picture square, see every stitch of it in 3D, and get the pattern to make it.

- **Toys**: drag the outline of each part; the app turns it into rounds of single crochet with increases and decreases. Drag parts around on each other, in pairs or all around. Eyes, nose, smile.
- **Picture squares**: paint stitches, or turn a photo into a few yarn colours. The photo stays in the browser.
- **Pattern**: yarn, metres (an estimate), hook, rounds, where to sew. US or UK terms, right- or left-handed. Print it, copy it as text, or share the design as a link; the design is in the part after `#`, which is not sent to a server.
- **Crochet along**: one round at a time, with the piece growing as yours does. Your place is kept.

Designs are kept in the browser. Works offline after the first visit.

## How it works

- `pattern.js`: outline to rounds. The wanted circumference of each round goes through a dynamic program that prefers multiples of six, few changes, and never more than double or less than half. The shape on screen comes from the resulting counts, not from the drawing: each round keeps its height along the surface and stuffing evens out neighbouring rounds. All lengths are in stitches, so thicker yarn gives a bigger toy from the same pattern.
- `build.js`: puts parts on the surface of other parts, copies them, finds the stitch at a place.
- `words.js`: the pattern in words. `photo.js`: photo to chart. `model.js`: examples, checks of foreign data, links. `stage.js`: three.js, one modelled stitch drawn thousands of times. `app.js`: the interface.

## Tests

`node --test` works every written round of the example toys stitch by stitch and checks the counts. `node smoke.js [toy] [edit] [flat] [along] [phone] [offline]` drives the real page; the parts can run at the same time. After a change to a stored file, run `node tools/version.mjs`.

Not tested against a real crocheted piece: the size, the yarn length and the way the stuffing evens out the shape are calculated.

Fonts: Albert Sans and Shrikhand, SIL Open Font License (`font/OFL.txt`).
