# Squash

Squash against the computer on a full-size court, in three.js. Swipe (or hold a key) to play a drive, drop, lob, boast or kill; the ball flies and bounces by physics, a marker applies the rules, and the score is a point a rally to 11. Open `index.html` from any static server (three.js comes from unpkg via an import map), for example `python3 -m http.server --bind 127.0.0.1` in `vibes/` and then `/squash/`. It installs as a PWA and works offline after the first visit.

![](shot_court.png)

## Playing

Two computers play behind the menu. Pick an opponent (Club, County, Pro), a match length, the tin (48 cm, or the tour's 43 cm) and press Play.

Your player is blue. By default it runs for you: the **blue ring** on the floor is where it is heading, the **orange ring** is where the ball bounces next, and a **ring closes on the ball** as it comes into reach. Swing as that ring turns green (the last 0.18 s). Swing earlier and the stroke is still played for you at the right moment, but a little loose, and the shot line says "early". Swing late and you take the ball wherever it has got to. After each stroke the foot of the screen names it, with its speed and how it came out: Perfect, Good, Loose or Scrambled.

| | Touch or mouse | Keyboard |
|---|---|---|
| Drive | swipe up; faster is harder | hold `S` or `Space` for weight, let go to swing |
| Drop | short swipe up | `D` |
| Lob | swipe down | `A` |
| Boast | swipe sideways | `W` |
| Kill | very fast swipe up (the ball has to sit up) | `E` |
| Side | lean the swipe left or right | `←` `→` held while a shot key is down |
| Move | tap the floor | arrows (with no shot key down) |
| Serve | swipe up; tap the other box first to change box | `S` hard, `A` lob; `←` `→` first to change box |

`P` pauses, `C` changes camera (behind the glass, or high), `M` mutes, `T` hides the markers. "I run" in the menu turns the auto-run off: then nothing moves you but the arrows and taps.

Legs are the bar under each name. Running empties it, more the longer the rally goes on; tired players are slower and looser. Most of it comes back between points, and the hatched part only at the break between games.

URL options: `?level=easy|medium|hard`, `?bestOf=1|3|5`, `?tin=0.43`, `?cam=high`, `?seed=7`, `?play` (skip the menu), `?server=0|1`, `?pause` (step it by hand through `__squash.step(n)`).

## Homework: the squash games that came before

- **Jonah Barrington's Squash** (New Generation Software, 1985, Spectrum / C64 / later DOS): a court seen from behind, the ball's bounce read from its shadow, four levels, and it was known for Barrington's digitised voice calling the score. Kept here: the view from behind, the shadow under the ball, and a marker who speaks the score (the browser's speech synthesis).
- **Jahangir Khan's World Championship Squash** (Krisalis, 1991, Amiga / ST / Spectrum): an isometric court, the rules applied properly (legal serves, a spin of the racket for service), three ball speeds, and a knockout in which wins improve your speed, fitness or touch. Reviews liked the pace and found the weight of shot awkward to change. Kept here: the rules, and weight of shot as the one thing a held key or a swipe's speed sets.
- **PSA World Tour Squash** (Team6 / Alternative Software, Wii, 2015): the licensed tour players, a career that grows speed, power, fitness and tactics, and a vocabulary of real shots (nicks, boasts, corkscrews, dives). Kept here: the shot vocabulary a rally is named in, the 17 inch tour tin as an option, and opponents that differ in exactly those four things.
- **Tennis Clash** (Wildlife, mobile): not squash, but the best touch control a racket game has had. Tap to move, swipe to hit; the swipe's direction is the shot's direction and its speed the power; a stamina bar you attack by moving the opponent corner to corner; matches of a few minutes. Kept here: the whole control scheme, the legs bar, and One game as a match length.
- **Solo Squash / SL Squash** (solosquash.com): the deepest squash game there is. Hold a shot key to take the racket back and let go as a ring closing on the ball turns green; the arrows aim while the key is down; timing, position and weight decide how tight or loose the ball comes out; a blue ring where to stand and an orange ring where the ball bounces; legs with a reserve that only comes back between games; nicks; and a court to the WSF's numbers. It also has lets, strokes and a video referee, postures, momentum, drills, rivals and online play. Kept here: the timing ring, the two floor rings, loose balls as the price of bad timing or a stretch, and legs with a reserve. Left out: everything in the second list.
- **squash.skillsafe.ai**: a browser squash whose subject is the ball itself, with restitution that depends on temperature and on impact speed (a hard-hit ball gives back less). Kept here: restitution that falls with impact speed. The ball here is always at match temperature.

Sources: [archive.org on Jonah Barrington's Squash](https://archive.org/details/msdos_Jonah_Barringtons_Squash_1988), [archive.org](https://archive.org/details/zx_Jahangir_Khans_World_Championship_Squash_1991_Krisalis_Software_128K) and [My Abandonware](https://www.myabandonware.com/game/jahangir-khan-world-championship-squash-16i) on Jahangir Khan's, [Nintendo Life](https://www.nintendolife.com/news/2015/04/just_when_you_thought_the_humble_wii_was_dead_here_comes_psa_world_tour_squash) and [the PSA](https://www.psasquashtour.com/news/psa-world-tour-squash-available-for-wii/) on PSA World Tour Squash, [GameAnalytics](https://www.gameanalytics.com/blog/how-tennis-clash-scored-a-golden-set) and the [Tennis Clash wiki](https://tennis-clash.fandom.com/wiki/Stamina) on Tennis Clash, and the help pages of [solosquash.com](https://solosquash.com/) and [squash.skillsafe.ai](https://squash.skillsafe.ai/). Barrington's digitised voice is from memory, not from one of these pages.

## The court

`court.js` holds the World Squash Federation's singles court, in metres, and everything else reads it from there:

| | |
|---|---|
| Length, width | 9.75, 6.40 (diagonal 11.665) |
| Front wall line, lower edge | 4.57 |
| Back wall line, lower edge | 2.13 |
| Side wall lines | straight from 4.57 at the front to 2.13 at the back |
| Service line, lower edge | 1.78 |
| Tin, to its top | 0.48 (0.43 on the professional tour) |
| Short line, back edge to the back wall | 4.26 |
| Service boxes, inside | 1.60 square |
| Lines, and the board on the tin | 0.05 wide |
| Clear height | 5.64 |
| Ball | 40 mm, 24 g |

The lines are geometry, not texture, so they are exact at any zoom. A ball touching a line is out, or a fault on a serve, as in the rules.

## How it works

- `physics.js`: the ball. Gravity, quadratic drag (Cd 0.47, which is 0.0148 v² for a 24 g, 40 mm ball), and an impact with normal restitution, Coulomb friction (0.45) and spin for a thin shell. Restitution falls with impact speed, `e = 0.829 - 0.150 ln v`, held between 0.26 and 0.58: a drop from 254 cm rebounds 28 %, inside the WSF's range for a double yellow dot at 45 °C, and at 25 m/s the ball gives back about 0.35. That is why a 150 km/h drive leaves the front wall at 40 km/h and a squash rally fits in a room. Backspin makes the ball die off the front wall; a ball that grips leaves a wall squarer than it met it. A ball that meets floor and wall together is a nick and rolls out.
- `rules.js`: the marker. Down (the tin, or the floor first), Out (on or above a line, or the ceiling), Not up (a second bounce), and a serve's faults (on or below the service line, a side wall first, the first bounce outside the opposite back quarter or on its lines). Scoring is a point a rally to 11, two clear from 10 all, the winner serves, alternating boxes while winning, the box chosen at hand-out.
- `shots.js`: strokes are solved, not scripted. A stroke names where the ball should first bounce (or, for a boast, where on the front wall by way of which side wall) and its pace; the launch direction is found by shooting trial flights through the same physics. Nothing steers the ball after it leaves the racket. A lob that cannot carry is given weight; a ball dug up near the front wall is given less, as a player would.
- `ai.js`: reading the ball. The flight is predicted ahead through the physics and the rules; the best contact a pair of legs can reach on it is the plan (it prefers a ball at a comfortable height, off the walls, and a volley by how aggressive the player is; a lunge reaches 0.75 m further and costs tightness). The computer scores each candidate stroke by solving it, flying it, and asking the same question of its opponent from where they will be standing: how little time does this leave them, against how likely am I to hit the tin from here.
- `game.js`: the match in fixed steps of 1/240 s, with no drawing in it. How loose a stroke comes out is the sum of stretch, running speed, tired legs, the incoming pace, a ball on a wall and the player's own level, less a bonus for a swing timed inside the green; looseness moves the ball off the side wall, lifts it over the tin, takes a length short and widens the scatter. Players accelerate at 5.2 to 7.3 m/s² up to 4.2 to 5.1 m/s, a little under what professionals manage, so that a good drop from the front can win.
- `view.js`: the court, two jointed figures posed from the game (run cycle, lunge, forehand and backhand swings), the ball drawn at least seven pixels wide with a halo and a shadow, the markers, fading marks on the front wall, and a camera pulled back until the whole court fits whatever the screen's shape.
- `audio.js`: racket, plaster, floor, tin and shoes, synthesised, in a short bright room; the marker's calls are spoken.

## What is not in it

- No lets or strokes. The ball passes through the other player, and the players shoulder past each other. An interference rule that only fired when the ball hit someone rewarded aiming at the opponent, so it came out; a real one needs a referee's judgement of lines to the ball and room to swing.
- The ball is always warm. No warm-up, no cold ball that dies.
- One swing timing, no disguise, no dives, and the computer does not read your wind-up.
- The computer picks its strokes one move deep. It knows not to leave you a ball at the front while it is at the back, and little else about the next shot but one.

## Checks

- `node --test squash.test.js`: 14 tests. The court's numbers, the bounce test and restitution at pace, the ball staying in the court and coming to rest, backspin, strokes landing where they are aimed, the boast's two walls, every call the marker makes, the scoring to a match ball, a whole match between two computers, the Pro beating the Club player three times of three, a scripted person beating the Club player through the same `swing()` the page uses, and a person who never swings losing.
- `node smoke.js`: 29 checks in headless Chromium over CDP (`cdp.js`, no dependencies), on a server bound to 127.0.0.1. The page loads with no console errors, the whole court is on screen at 1280 x 800, 390 x 844 and 844 x 390, a key press and a swipe become strokes, a tap moves the player, a serve from a chosen box is good, a game is played to its end and the result card shows it, the menu pauses, the demo plays, and every file the service worker precaches exists. It writes the `shot_*.png` here.
- `node tools/sim.mjs medium,hard 5`: computers against each other, headless, with how rallies end and which strokes are played. `human` as the first name plays through `swing()` with perfect timing (`EARLY=0.4` for a person who always swings too soon). With the levels as they are: Club against Club averages 7 shots a rally, County 9, Pro 16; the perfect timer beats Club 11-0 and County about 11-3 and loses to Pro about 4-11; the early swinger beats County about 11-7.

![](shot_phone.png)
