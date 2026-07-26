# Carpe Verbum

Learn the thousand commonest Latin words by playing. An installable web app that
works offline, keeps your progress on your device, and needs no account and no
server.

## Playing

Open the app, tap Play, and answer. A round takes about a minute.

There are no chapters. All 997 words sit in one pool, and new ones arrive in
order of how often they actually turn up in Latin, so the words that do the most
work come first whatever subject they belong to.

| Mode | What it is |
|---|---|
| **Blitz** | Sixty seconds, tap the meaning, build a streak. |
| **Arena** | Three lives, waves of five. After each wave, bank what you have won or push on at a higher multiplier and risk it. |
| **Match** | Pair Latin with English on a grid. No timer. |
| **Beasts** | A boss fight drawn from the words you get wrong most. |
| **Translate** | Read a Latin sentence and build the English by tapping word tiles. Sentences unlock only when you know every word in them. |
| **Learn** | New words, one at a time, with nothing at stake. |

Progress is tracked by a spaced repetition schedule, separately for recognising a
word and for producing it. Every mode draws its questions from that schedule, so
playing and studying are the same activity.

## Installing

Open the site in Chrome on Android or Safari on iOS and choose "Add to Home
Screen". It gets its own icon, opens without browser chrome, and works with no
network at all once installed.

## Where the words come from

The vocabulary is the **Latin Core Vocabulary** from
[Dickinson College Commentaries](https://dcc.dickinson.edu/latin-core-list1),
compiled by Christopher Francese and Meghan Reedy, with frequency data from
LASLA at the University of Liège. It is 997 lemmas covering roughly 75% of the
words in a typical Latin text, and it is used here under **CC BY-SA 3.0**.

Word forms were cross-checked at build time against
[Collatinus](https://github.com/biblissima/collatinus) by Yves Ouvrard and
Philippe Verkerk. Collatinus is GPL v2+; its data files are build-time inputs
only and are not redistributed here.

`src/data/words.json` is a derivative of the DCC list and carries the same
CC BY-SA 3.0 licence. The application code is MIT.

## Building

```
python3 build/fetch_sources.py   # download DCC and Collatinus into build/sources
python3 build/parse_words.py     # DCC CSV  -> src/data/words.json, with reports
python3 build/gen_sentences.py   # verified paradigms -> src/data/sentences.json
python3 build/make_icons.py      # SVG -> the PNG icon set
python3 build/assemble.py        # src/ -> docs/, stamping the cache name
npm test                         # the JavaScript suite
python3 -m unittest build/test_morph.py   # the Latin paradigms
python3 build/shoot.py           # drive it in a real browser and screenshot it
python3 build/offline_test.py    # prove it still runs with the network off
```

### How correctness is checked

Getting Latin wrong is worse than shipping nothing, so several things are
verified rather than assumed:

- **The headword split round-trips.** Every parsed entry is reassembled and
  compared byte for byte against the DCC source. Zero mismatches.
- **Gender is cross-checked** against Collatinus, an independently compiled
  source. The one real disagreement, `hiems`, was settled by hand in DCC's
  favour and is recorded in the build.
- **Every word is gradeable.** No entry ships without at least one accepted
  answer.
- **No question has two right answers.** Every one of the 997 words is checked
  against its generated multiple-choice options in both directions.
- **The paradigms are tested** against published tables before any sentence is
  built from them, and every lexicon entry regenerates DCC's own headword,
  macrons included, or the build fails.
- **The app is photographed** at a real phone viewport and driven through every
  mode, and the screenshot pass fails if a stray `null` ever reaches the screen.

Reports land in `reports/`.
