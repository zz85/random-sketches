# ¡Órale!

Mexican Spanish for one learner, on a phone or a laptop. You hear it, say it and play with it, and it
brings things back just before you'd forget them. No account, no server; after the first visit it works offline.

```
python3 -m http.server --bind 127.0.0.1   # any static server, from vibes/, then open /orale/
node --test                                # data, numbers, schedule, judging, lessons, games, recordings (11 tests)
node smoke.js                              # headless Chromium, half a minute: every exercise, game and a scene, offline
                                           # (one part: learn, games or scenes; CHROME=/path/to/chrome to override)
node tools/make_icons.mjs                  # icon.svg -> icon-192.png, icon-512.png
```

## Using it

- **Learn**: press Start once a day. You get what is due plus eight new things (4 or 14 if you prefer). The flags are the
  17 units in order; each fills with colour as you learn it, and any can be opened early. Already know something?
  *I know this already* skips it ahead a week.
- **Exercises** go from recognising to producing: hear it, pick the Spanish, build the sentence, say it out loud, write it.
  Missing accents pass with a remark. A wrong ending (*quiere* for *quiero*) or article (*el llave*) doesn't.
- **Saying it**: you speak, then compare yourself with the recording. In browsers with speech recognition a setting lets the
  microphone check you; the browser may send that audio to its maker, so it is off until you turn it on.
- **Play**
  - *Lotería*: Mexican bingo against Doña Lupe. Captions vanish from the cards you know, and the caller speeds up when you win.
  - *The taco stand*: eight customers order by voice (*tres de suadero, sin cebolla, para llevar*). Make it, then say the price.
  - *The sentence machine*: 10 starts and 12 endings, 90 seconds, as many sentences as you can.
  - *Prices by ear*: hear a number, type it.
  - *Scenes*: taxi, taquería, market, hotel, party, pharmacy. Pick what to say, and find out what the wrong ones really
    mean. Then play it from memory, out loud.
- **Words**: everything, searchable in Spanish or English.
- Keyboard: `1`–`4` to answer, space to hear it again, Enter to go on, Esc to leave.

About 15 minutes a day works better than an hour on Sunday. At eight new things a day the course takes about four weeks. It
is a base to start talking with, not fluency: use it on people as soon as you can.

Progress is in this browser's storage. **Back up progress** on the Learn screen saves it to a file; do that now and then,
since Safari may clear a site you haven't installed or opened for a week.

## The voices

597 recordings in two Mexican voices from [Piper](https://github.com/OHF-Voice/piper1-gpl), `es_MX-claude-high` (Apache 2.0) for
the lessons and `es_MX-ald-medium` (Unlicense) for the people you meet, packed in `audio.bin`. `tools/make_audio.py` records up
to twelve takes of each and keeps the one Whisper understands best; it understood 579 of them, and lists the rest. They are
synthetic voices, good for the ear but no substitute for people. The Spanish was written by an AI and not checked by a native speaker.

## How it's put together

`data.js` everything taught, one line per item · `core.js` numbers, schedule, judging, lessons, game rules (no DOM) ·
`app.js` the screens and exercises · `games.js` the games · `audio.js`

The schedule is a ladder of 1, 3, 7, 16, 35 and 90 days. Right when due climbs a step, a miss drops two, extra practice doesn't
climb. To add words, add lines to `data.js`, record (`tools/make_audio.py` has the commands), bump `VERSION` in `sw.js`.

Font: [Sansita](https://github.com/Omnibus-Type/Sansita), SIL Open Font License (`font/OFL.txt`).
