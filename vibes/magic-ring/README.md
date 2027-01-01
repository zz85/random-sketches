# Magic Ring

Two pages: **Simple filet** (`index.html`), one grid and one pen, and the **3D studio** (`studio.html`) for toys, pictures and granny squares.

## Simple filet

Tap squares filled or open, drop in a motif (13, a name in letters, or your own designs), repeat it over the grid, mirror, undo. Up to 12 yarn colours; the open squares take the one used most, or one you choose. Shows the chart or the net as yarn. The rows are written as squares or stitch by stitch and can be ticked off. Share a picture, a link or a print. Up to 100 x 100 squares; two fingers zoom. `filet.js` has the motifs and the rows, `filet-app.js` the page; neither needs three.js.

## 3D studio

Design a crochet toy or a picture square, see every stitch of it in 3D, and get the pattern to make it.

- **Toys**: drag the outline of each part; the app turns it into rounds of single crochet with increases and decreases. Drag parts around on each other, in pairs or all around. Eyes, nose, smile.
- **Picture squares**: paint stitches, or turn a photo into a few yarn colours. The photo stays in the browser.
- **Granny squares**: a blanket of squares, open or solid, with a colour for every round. Draw the kinds of square onto the blanket or let it arrange them, then the seams and a border.
- **Stitches**: single, half double and double crochet, for each part of a toy or a whole picture. Granny squares are double crochet.
- **Pattern**: yarn, metres (an estimate), hook, rounds, where to sew. US or UK terms, right- or left-handed. Print it, copy it as text, or share the design as a link; the design is in the part after `#`, which is not sent to a server.
- **Crochet along**: one round at a time, with the piece growing as yours does. Your place is kept.

Designs are kept in the browser. Works offline after the first visit.

## How it works

- `pattern.js`: outline to rounds. The wanted circumference of each round goes through a dynamic program that prefers multiples of six, few changes, and never more than double or less than half. The shape on screen comes from the resulting counts, not from the drawing: each round keeps its height along the surface and stuffing evens out neighbouring rounds. All lengths are in stitches, so thicker yarn gives a bigger toy from the same pattern.
- Double crochet rounds are closed with a slip stitch, the others run in a spiral. Flat circles grow by 6, 8 or 12 stitches a round, which follows from the heights of the stitches.
- `granny.js`: squares, seams and border as stitches in a plane, and their pattern. A side grows by twice the height of a double crochet, which is one group of three and a chain, or four stitches.
- `build.js`: puts parts on the surface of other parts, copies them, finds the stitch at a place.
- `words.js`: the pattern in words. `photo.js`: photo to chart. `model.js`: examples, checks of foreign data, links. `stage.js`: three.js, one modelled stitch drawn thousands of times. `app.js`: the interface.

## Tests

`node --test` works every written round of the example toys stitch by stitch and checks the counts. `node smoke.js [toy] [edit] [flat] [granny] [tall] [filet] [along] [phone] [offline]` drives the real page; the parts can run at the same time. After a change to a stored file, run `node tools/version.mjs`.

Not tested against a real crocheted piece: the size, the yarn length and the way the stuffing evens out the shape are calculated.

Fonts: Albert Sans and Shrikhand, SIL Open Font License (`font/OFL.txt`).
