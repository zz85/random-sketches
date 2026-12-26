# Supra სუფრა

Georgian from zero, on a phone: the 33 letters, first words, everyday phrases, numbers in
twenties, and the sounds English doesn't have. A supra is the Georgian feast. No account, no
server; after the first visit it works offline.

```
python3 -m http.server --bind 127.0.0.1   # any static server, from vibes/, then open /supra/
node --test                                # data, numbers, schedule, lessons, games, recordings (15 tests)
node smoke.js                              # headless Chromium, four parts side by side, about a minute: every kind of
                                           # exercise, all 33 letters traced, the games, offline (CHROME=/path/to/chrome)
node tools/make_icons.mjs                  # icon.svg -> icon-192.png, icon-512.png
```

## Using it

- **Learn**: press Start for the day's practice, what is due plus up to five new things from the unit you're on.
  The 27 units are wine jars (qvevri) in a cellar and fill as you learn: amber for letters, red for the rest.
  Any of them can be opened early. Words in the letter units use only letters you've met.
- **Exercises** go from choosing to producing: read, listen, say it from English, spell (among the letters it is easily
  confused with), put a phrase in order, type a number you hear, write a letter.
- **Letters**: each one's name and sound, and a pad to write it on. *Watch* uncovers it, *From memory* hides the guide.
- **Words**: everything, searchable in English, Georgian or Latin letters, apostrophes or not.
- **Numbers**: type any number up to 999,999 to hear it and see it taken apart. 75 is three bunches of twenty grapes and fifteen.
- Keyboard: `1`–`4` to answer, space to hear it again, Enter to go on.

Games and conversations:

- **The supra**: eight guests order by voice (*ori khach'ap'uri da sami khink'ali*), you bring the dishes, then ring up the bill you hear.
- **Twins**: კარი *door* or ქარი *wind*? Near sounds side by side, then a test of twelve. What you miss comes up more often.
- **Scenes**: six conversations of five turns (taxi, restaurant, market, hotel, feast, pharmacy). A wrong reply tells you what you
  really said. Then play it again from memory: say your line aloud, compare, and judge yourself.
- **Marshrutka**: a town is called and three minibuses drive past, signs in Georgian only. Catch the right one; they get faster.

Progress is in this browser's storage. **Back up progress** on the Learn screen saves it to a file; do that
now and then, since Safari may clear a site you haven't installed or opened for a week.

## The Georgian

Latin spelling is the national romanisation, made from the script: an apostrophe marks a held (ejective) consonant,
`k' t' p' ts' ch' q'`; without it `k t p ts ch` come with a puff of breath. It fades out per word as you learn it; there is a setting.
The course was not checked by a native speaker.

## The voice

524 recordings and their slow versions, made with [Piper](https://github.com/OHF-Voice/piper1-gpl)'s `ka_GE-natia-medium` voice.
`tools/make_audio.py` records up to sixteen takes of each and keeps the one that two Georgian speech recognisers
([1](https://huggingface.co/m3hrdadfi/wav2vec2-large-xlsr-georgian), [2](https://huggingface.co/xsway/wav2vec2-large-xlsr-georgian))
write down best. For Twins, a take must also be likelier to be its own word than its twin; words whose recordings failed that
(*q'eli/kheli*, *k'udi/kudi*) were replaced by others. It is still a synthetic voice.
Six short clips the recognisers did not make out: გზა, კი, ზღვა, ვჭამ, ჰაე, ყანწი.

**Licence**: the voice was trained on RHVoice's Natia, © 2013–2018 Beqa Gozalishvili, Olga Yakovleva, Vladimer Urdulashvili:
free for individuals' personal use and for individuals to pass on, not for organisations or products
([terms](https://github.com/RHVoice/RHVoice/blob/master/doc/en/License.md)). Ask them before using `audio.bin` for anything else.

## How it's put together

`data.js` everything taught, one line per item · `core.js` numbers, schedule, lessons, the games' rules (no DOM) ·
`write.js` judging handwriting · `pad.js` the pad · `audio.js` · `app.js` the screens · `games.js` the games

The schedule, the pad and the lesson engine come from [Alefba](../alefba/). New in the pad: მ and ნ are alike enough
to pass for each other, so what is written as one is also tried as the other.

To add words, add lines to `data.js`, record (`tools/make_audio.py` has the commands), bump `VERSION` in `sw.js`.

Fonts: [Noto Sans and Noto Serif Georgian](https://github.com/notofonts/georgian), SIL Open Font License (`font/OFL.txt`).
