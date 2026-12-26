# Alefba الفبا

Persian from zero: the 32 letters, first words, numbers and everyday phrases, for one
learner on a phone. It speaks, it listens to what you type and looks at what you write,
and it brings things back just before you'd forget them. No account, no server; after the
first visit it works offline.

```
python3 -m http.server --bind 127.0.0.1   # any static server, from vibes/, then open /alefba/
node --test                                # data, numbers, schedule, lessons, handwriting, recordings (13 tests)
node smoke.js                              # headless Chromium, about a minute: every kind of exercise, all 32 letters
                                           # traced, the bazaar, offline (CHROME=/path/to/chrome to override)
node tools/make_icons.mjs                  # icon.svg -> icon-192.png, icon-512.png
```

## Using it

- **Learn**: press Start for the day's practice, what is due plus up to five new things from the unit
  you're on. The tiles are the 24 units in order; a star fills with glaze as you learn it, and any of
  them can be opened early. Letters and words alternate, so words in the letter units use only letters you've met.
- **Exercises** go from choosing to producing: read, listen, say it from English, spell with letters that
  join as you place them, put a phrase in order, type a number you hear, write a letter.
- **Letters**: each letter's four shapes, its sound, and a pad. *Watch* uncovers it from right to left,
  *From memory* hides the guide. The pad tells you if a dot is missing. Words can be written too (open one, *Write it*).
- **Words**: everything, searchable in English, Persian or Latin letters (accents don't matter).
- **Numbers**: type any number up to 999,999 to hear and see how it is built; drills by range, and prices.
- **The bazaar**: run a stall for eight customers. They ask in Persian (*se tâ sib o do tâ limu*), you fill the
  basket; later they name a price and you ring it up. Help costs coins.
- Keyboard: `1`–`4` to answer, space to hear it again, Enter to go on.

Progress is in this browser's storage. **Back up progress** on the Learn screen saves it to a file; do that
now and then, since Safari may clear a site you haven't installed or opened for a week.

## The Persian

Phrases are the spoken Persian of Tehran (*mi-khâm*, not *mi-khâham*), with the written form in a note where it differs.
Latin spelling: `â` as in father, `a` as in cat, `kh` as in Bach, `gh` far back in the throat, `'` a catch in the throat.
A hyphen marks a small ending or prefix, and the stress falls just before it (*khub-am*). It fades out per word as
you learn it; there is a setting.

## The voice

Browsers rarely have a Persian voice, so the recordings ship with the app: 369 clips and their slow versions,
made with [Piper](https://github.com/OHF-Voice/piper1-gpl)'s `fa_IR-ganji-medium` voice (CC0) and packed in `audio.bin`.
Written Persian leaves out short vowels, and Piper's reading of the script got many wrong (*noh*, nine, came out as
*na*, no; the linking *-e* was dropped). So `tools/clips.mjs` makes the phonemes from the Latin spelling in `data.js`.
`tools/make_audio.py` then records up to eight takes of each clip and keeps the one Whisper understands best.
It is still a synthetic voice, and a recogniser's opinion: check anything that matters with a Persian speaker.

Any number is joined from recordings of 0–99, the hundreds and *hezâr*.

## How it's put together

`data.js` everything taught, one line per item · `core.js` numbers, schedule, lessons, bazaar (no DOM) ·
`write.js` judging handwriting · `pad.js` the pad · `audio.js` · `app.js` the screens

- **Schedule**: a ladder of 1, 3, 7, 16, 35 and 90 days. Right when due climbs a step, a miss drops two, extra practice doesn't climb.
- **Handwriting**: the letter from the font is the model. Its parts (body, each dot) must all be passed over by the pen,
  no piece larger than 5 % left out (that's what separates گ from ک), and the pen must stay near it. It checks the shape, not the stroke order.

To add words, add lines to `data.js`, record (`tools/make_audio.py` has the commands), bump `VERSION` in `sw.js`.

Font: [Vazirmatn](https://github.com/rastikerdar/vazirmatn), SIL Open Font License (`font/OFL.txt`).
