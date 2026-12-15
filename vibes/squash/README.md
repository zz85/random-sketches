# Squash

Squash against the computer on a full-size court, in three.js. Swipe (or hold a key) to play a drive, drop, lob, boast or kill; the ball flies and bounces by physics, a marker calls the ball and a referee gives lets and strokes under the World Squash rules, and the score is a point a rally to 11. The players are bodies that cannot pass through each other and move as professionals do: a split step, a few strides, a lunge in on the lead leg, side on to the ball, and back out to the T. Eight professionals to play against, or as. Open `index.html` from any static server (three.js comes from unpkg via an import map), for example `python3 -m http.server --bind 127.0.0.1` in `vibes/` and then `/squash/`. It installs as a PWA and works offline after the first visit.

![](shot_lunge.png)

## Playing

Two of the professionals play each other behind the menu. The menu is small enough for a phone, upright or on its side: an opponent and who you play as (yourself, or one of the eight), each a face with arrows either side to step through them and a name that opens a dropdown; a match length; Play. The rest is under Options: the touch profile, the racket (a modern teardrop, or the old round head on a long shaft), whether your feet are run for you, the markers, and the tin (48 cm, or the tour's 43 cm).

![](shot_phone_menu.png)

Your player is on the left of the scoreboard. By default it runs for you: the **blue ring** on the floor is where it is heading, the **orange ring** is where the ball bounces next, and a **ring closes on the ball** as it comes into reach. Swing as that ring turns green (the last 0.18 s). Swing earlier and the stroke is still played for you at the right moment, but a little loose, and the shot line says "early". Swing late and you take the ball wherever it has got to. After each stroke the foot of the screen names it, with its speed and how it came out: Perfect, Good, Loose or Scrambled.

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
| Let, please | the Let button, when it shows | `F` |
| Dive (when Dives is off) | double-tap, or the Dive button when it shows | `X` |

Options › Touch picks one of three touch profiles; sideways is the boast and a lean picks the side in all of them:

| | Classic | Reverse | High-low |
|---|---|---|---|
| Drive | swipe up | swipe down | fast swipe up |
| Drop | short swipe up | short swipe down | short swipe up |
| Kill | very fast swipe up | very fast swipe down | swipe down |
| Lob | swipe down | swipe up | slow swipe up |

Reverse is Classic upside down. High-low follows the ball: up goes to the front wall (fast a drive, slow a lob, short a drop) and down is the kill.

**Turn by turn** (Options › Control). Swing as usual and the game stops and waits for a target: tap the front wall to hit that spot (above 2.7 m it is a lob, within half a metre of the tin a kill), the floor for where the ball should first bounce (in the front third it is a drop), or a side wall for a boast. While the game waits, the shot under the pointer (or under a finger: touch, slide, let go) is flown ahead and drawn as a dotted path, with a ring where it meets the front wall and a ring where it lands, and named at the foot of the screen; it turns red if it would be down or out. A swing made early stops the game before the ball arrives, and the path is then drawn from where the ball will be played. The path is the shot as aimed: the racket's scatter is added when it is played. On a keyboard the shot keys choose instead, with no path. If you do not swing, the game stops by itself as the ball reaches you, and the shot counts as untimed, so a little looser.

**What the sights can play** (turn by turn and Pause to aim). A point on the front wall is a drive there (high a lob, just over the tin a kill); a point on the floor where it should land (near the front a drop); the side wall on your side a boast, the far one a reverse boast (it crosses the court first; named so on the chip), each meeting the front wall higher the higher the side wall is picked; and the floor behind where the ball will be played (deeper than 6.4 m) a back-wall boast, struck up into the back wall at 28 to 40 m/s so it carries the length of the court and dies about 1.5 m from the front wall (`via: 'back'` in `shots.js`). Pointing: a quick tap or click plays at medium weight, and holding builds it from soft to full over a second, on the power bar; the slingshot's pull sets it as before.

**Pause to aim** (Options › Control, `?control=pause`). Between Live and Turn by turn: the rally runs live and a swipe plays as it does in Live, but a ball you leave stops the game as it reaches you, for 1 s (Options › Aim time: 0.6, 1, 1.5 or 2.5 s, `?aimTime=`), to aim it as in turn by turn (pointing, or the slingshot), with the time left at the top. When it runs out the shot the sights show is played, a straight drive if nothing was aimed at; a finger still down holds it until it is lifted, and the clock stops with the menu. Aim with › Slow motion, the default (`?aimSlow=0` for a stop), slows the game instead of stopping it: from 0.35 s before the ball arrives it runs at 0.35 / aim time (a third at 1 s), the sights redrawn ten times a second as it comes, and the shot shown is played if the ball gets there first (a finger still pulling holds it). The crosshair button in the corner, or `Q`, turns Pause to aim on and off, back to the control it came from. The stats page counts each player's volleys and half volleys. The release isn't timed there, so it plays as Easy.

**Assisted timing.** Your feet and the racket's timing are done for you, but in Live the moment you let go of a swipe, key or pull picks which contact you make: the first that your legs reach from 0.12 s after it (`planAt` in `ai.js`, `PICK_LEAD`). In the air that is a volley; within 0.12 s of the bounce a half volley, a little looser; then off the bounce; and once nothing is comfortably in reach, the nearest thing to it, a stretched lunge or a dive. With nothing in reach until 0.3 s after it (the ball not yet off the front wall, say) the racket swings through nothing, and you can swing again a quarter of a second later. A swipe made with the game held for the swipe guide, and turn by turn, are timed for you as before. Swinging 0.1 s after the opponent's stroke, 0.7 s and 1.9 s: mostly air swings; a third volleys; none. The ring on the ball is up the whole way in and coloured by what letting go now would play (`game.pickNow`: grey too soon, blue volley, teal half volley, green off the bounce, orange stretch, red dive), with the word beside the ball. Options › Timing › Easy is the old Assisted: a swing let go early waits for the best contact.

**Swipe guide.** For a new player: a finger put down when a swipe would play a shot (your serve, or the ball coming to you in Live) brings up a radial menu round it, after 0.04 s and fading in over 0.12, so a practised flick never sees it. The middle disc is the short swipes and the ring the long ones; each slice is a shot (drive left, straight, right; boast; lob; drop in the disc), with what speed does where it changes it ("fast: Kill", "slow: Lob"). The slices are read off `readSwipe` itself, so they are right for Classic, Reverse and High-low and for the serve. The shot the finger is on lights up. Options › Swipe guide: While learning (the first 40 swipes played, the default; choosing it again starts the count again), Always, Off. On a phone it is 15 % smaller. Whenever the guide is up the game holds still until the finger comes up, so it can be read and the swipe made at leisure. Tutorial (Options › Tutorial, the cap button in the corner or `G`, `?tutorial=1`; on for a new player, one with nothing saved): a press brings the guide up at once, whatever Swipe guide says; it plays on as the finger is lifted, and the swipe's speed is timed from when it started to move, so reading the guide does not make the swipe slow.

![](shot_phone_guide.png)

**Dives.** A ball that a full lunge will not reach can still be had with a dive, 0.75 m further. The ball comes back scrambled, the dive costs a sixth of the legs (and some of the reserve), and the player is on the floor for a second, which is long enough to lose the rally to the next shot or to give away a stroke for not clearing. Yours are automatic unless Options › Dives is off. With it off you choose: double-tap the court, press `X`, or tap the Dive button, which shows (with a hint, the first time) when a lunge will not reach the ball and a dive would. The ask stands for the ball in flight. A dive with no swing scoops the ball back as a cross-court lob; swing as well and it is your stroke, scrambled. The computer dives by its profile: Coll for nine balls in ten that are past his lunge, Willstrop for one.

`P` pauses, `C` changes camera (behind the glass, or high), `M` mutes, `T` hides the markers. "I do it" in the menu turns the help off: then nothing moves you but the arrows and taps, you clear your own shots, and you ask for your own lets.

Legs are the bar under each name. Running empties it, more the longer the rally goes on; tired players are slower and looser. Most of it comes back between points, and the hatched part only at the break between games.

URL options: `?opp=club|county|pro|farag|coll|ashour|gawad|matthew|willstrop|elias|gaultier`, `?self=you|farag|…`, `?assist=0`, `?swipe=classic|reverse|highlow`, `?racket=classic`, `?control=turn`, `?dive=0`, `?demo=farag,coll` (who plays behind the menu), `?bestOf=1|3|5`, `?tin=0.43`, `?cam=high`, `?seed=7`, `?play` (skip the menu), `?server=0|1`, `?pause` (step it by hand through `__squash.step(n)`).

## Match stats

The Stats button is in the pause menu and on the result card. It shows the match so far, from a recorder (`stats.js`) the game feeds every event and a position sample ten times a second:

- **Numbers**, for both players: rallies won, winners, errors (down, out, fault), referee's decisions won, shots played and of which kind, the average height on the front wall and the share below the service line, time within a metre of the T, distance run in rallies, and, for rallies lost to a second bounce, how far the player was from it.
- **Front wall**: every shot's first contact, in the player's colour. A ring is a serve, a cross a ball that was down or out.
- **Where you were**, one floor a player: time spent in each 40 cm square during rallies.
- **Rallies lost**, one floor a player. A rally lost to a second bounce is drawn as three moments: the loser when the ball was struck, at its first bounce and at its second (three dots, small to large, joined by their run), with a ring at the first bounce, a cross at the second, and a thin line for the gap that was left. The winner's three positions can be drawn too (open rings on a dashed line), and where the winning ball was struck (a small solid ball, dotted on to its first bounce). A menu above the floors picks a preset (Everything, Strike and bounces, the default, Bounce and end, End only) and a row of buttons turns each layer on or off; the choice is remembered. A white dot is where a ball that went down or out was played from; a square is a referee's decision. Tap a floor to step through its rallies one at a time; the caption says what beat whom ("2 of 11: beaten by your straight drive, shot 5").

![](shot_phone_stats_one.png)

## Lets and strokes

Two people share 62 square metres and one ball, so squash has a rule for getting in the way. This is Rule 8 (Interference) and Rule 9 (Ball hitting a player) of the World Squash Rules of Singles Squash 2025, which the PSA tour plays under. After hitting the ball a player must make every effort to clear, so that the opponent has:

| The striker is owed (8.1) | In the game (`interference.js`, seen from above) |
|---|---|
| Access to the ball | the straight line from where they are to where they will stand, 0.8 m to each side |
| Room for a reasonable swing | a strip through the ball along the wall, a metre back and a metre through, and the ball's side of the striker's body |
| The freedom to hit any part of the front wall | the fan of straight lines from the ball to the front wall |

A player is a circle 0.56 m across and two of them cannot overlap: they stop each other. The player who has just hit the ball picks its way back to the T twenty times a second, by the step that is least in the way of those three things and of its own shot coming back. The player going to the ball takes the straight line, goes round a body on it when there is time in hand, and is paced to arrive just before the ball, not to sprint into someone still getting out.

The striker stops and asks ("Let, please": `F`, the Let button, or automatically with the help on), and the referee decides:

| Decision | When | Rule |
|---|---|---|
| No let (the rally is lost) | nothing was in the way; or the ball could not have been got back anyway; or there was time to go round; or the striker left a clear line to find the opponent | 8.6.1, 8.6.2, 8.6.4, 8.8.2 |
| Let (played again) | held up, crowded in the swing, or part of the front wall shut, by an opponent doing all they could to clear | 8.6.6, 8.9.1 |
| Let | the shot would have hit the opponent by way of a side wall | 8.11.2, 8.11.3 |
| Stroke (the rally is won) | the opponent was not making every effort to clear | 8.6.5 |
| Stroke | the swing was prevented, whatever the opponent was doing | 8.9.2 |
| Stroke | the shot would have hit the opponent on its way straight to the front wall | 8.11.1 |

A swing there is no room for, or a shot that would hit the opponent, is never played: the game stops it and asks, which is the referee stopping play for safety (8.4). So nobody is hit on purpose, and aiming at the opponent wins nothing that standing in the way had not already lost. The opponent gets credit for where they would have been by the time the ball was played, and the striker gets back the time the hold-up cost. "Every effort" means still in the follow-through (0.45 s), or moving away, or trying to and brought up short, or with nowhere better to go. If the ball does hit someone: on its way to the front wall it is a stroke to the striker if it was going straight there and would have been good, a let if it was going by a side wall, and the other player's rally if it was going down (9.1); coming back off the front wall, whoever it hits loses the rally (9.2.1, 9.2.3).

It works both ways. With "I do it" chosen, stand on your own shot and the stroke goes against you.

How often: between two county players about 1 rally in 14 ends in a decision, between two professionals about 1 in 5 (their rallies are longer and they live on the T). Most are lets for access.

![](shot_stroke.png)

## Footwork

What was looked at, and what it says:

- **The PSA's own tracking** ([psasquashtour.com, 2018](https://www.psasquashtour.com/news/fitter-and-faster-than-ever-the-data-highlighting-squash-s-true-physical-demands/)): a match is "three-six meter sprints", 30 to 40 % of it (elsewhere "almost 50 per cent") backwards, each "followed by a lunge or dynamic movement to set up for a shot, before exploding back to the T". Over a kilometre a game.
- **Which leg** (Damon Leedale-Brown, Nick Matthew's conditioning coach, [Squash Magazine, March 2011](https://squashmagazine.com/2011/03/balancing-court-fitness-body-health-part-1/)): players "lunge significantly more onto our dominant side (right hand, right leg)". Counted over ten points of a final: Matthew 2.3 lunges on the right leg for each on the left, Ashour 3.4 to 1; Matthew is "one of the players who is more capable of stepping out onto his left leg mid-court on his backhand side".
- **Tracked video.** The court tracker next door (`../squash-court/tools/match.mjs`) was run on PSA broadcast clips from the [SquashAI dataset](https://github.com/squashai/datasets): a 17-minute compilation of rallies from several matches (Elias v Farag and James v Coll among them) and a 3-minute Gaultier v Farag clip. It places both players on the floor about five times a second. In the compilation, over 872 s with the court in view and 578 player-seconds tracked: speed of the body's centre (averaged over 0.6 s) median 1.65 m/s, 90th percentile 3.0 to 3.4, 99th 4.3 to 4.8; 25 % of the time within a metre of the T, 1.7 m from it on average. `node tools/track_stats.mjs` prints these from the tracker's output.

What the video could not give: there is too little tracked time on any one player (18 to 41 s) to tell them apart, and a tracker that finds a body's place on the floor does not see which way it faces or which foot leads. Those come from the two sources above and from how the game is coached: side on to the ball, stop short of it, lunge in, push back out.

How it is modelled:

- **In the game** (`game.js`, `ai.js`): a split step as the opponent strikes, and a first step that is slower if the player was still moving then; a stand point an arm, a racket and a short lunge from the ball (1.05 to 1.2 m, by reach), on the T side of it and never on the line the ball is coming down; a full lunge that reaches 0.4 to 0.7 m further and costs tightness; a run paced to be set 0.2 s before the ball; then straight back out. A club player has `overrun` instead: brakes late, stops 0.7 m from the ball and plays it cramped.
- **On screen** (`figure.js`): feet are planted on the floor and stay there while the body moves over them, stepping one at a time, more often the faster the player goes; the hips drop as far as the legs need. Over the last half second the body turns side on (82 degrees from the front wall in the picture above), the lead foot goes in to the ball (the right foot; the left on some forehands, often enough that the profile's left-leg share comes out, and for Matthew on one backhand in five), the trailing foot stays anchored, and the racket is taken back, meets the ball and goes through. A club player stays square to the front wall.
- **Checked against the video** (`node tools/sim.mjs pro,pro`): two tour professionals in the game move at a median 1.6 m/s, 90th percentile 2.8, 99th 3.9, spend 32 % of rallies within a metre of the T and 1.5 m from it on average, and cover 33 % of their distance going backwards. The middle matches the tracked clips; the 90th percentile is a little under theirs (3.0 to 3.4), which are top-ten rallies picked for their retrieving. A rally between them is about 9 shots and 14 s. Against a scripted person who gets back to the T, the club player spends 17 % of rallies within a metre of it and the person 48 %.

**Tactics** (`ai.js`, `node tools/tactics.mjs pro,pro`). The computer judges each shot from where its opponent will be when the ball is struck: still in the follow-through for 0.35 s, then coming back towards the T at the pace players recover in the game, about 1.9 m/s for a professional (37 % of top speed, measured over 1400 recoveries), not at a sprint. So a player pulled wide or deep is still some way out, and the shot that leaves them furthest to run scores best; a metre of running is also worth a little on its own (tired legs, a stretched reply). A ball played back the way they are moving costs them the stop and the turn first, which is what makes the shot behind them, to where they have just been, the one that sometimes wins outright. How well a player reads this is their `smart`: a club player takes the opponent to be back on the T and plays the ball wherever. With the opponent more than 0.8 m off centre, a tour professional sends four balls in five to the other half and the rest behind them; a county player about the same with less care for the wrong-footing, a club player two in three. Volleys: the better and more aggressive the player, the more readily the ball is taken before it bounces, from knee height up, to take the time away. Of rally shots, club 5 %, county 13 %, tour professionals about a third, Ashour and Matthew nearer 40 %.

## The players

`players.js`. All right-handed. The numbers are a reading of how each is described and seen to play, set so that each of the eight beats and loses to the others (`node tools/league.mjs 6`, six games a pairing: between 31 and 64 % of games won, and no pairing 6-0 both ways round; with so few games the order means little); they are not measurements, apart from the two left-leg shares. None of these players is connected with this game.

| | Known as | What the profile leans on |
|---|---|---|
| Ali Farag | Mr Fantastic | movement and reach, the ball held, drops and boasts |
| Paul Coll | Superman | the longest lunge and the legs that last longest; length, and little risk |
| Ramy Ashour | The Artist | volleys everything, goes for the kill, hits hardest; the legs go soonest |
| Karim Abdel Gawad | The Baby-Faced Assassin | the most disguise (the opponent sets off latest), touch, drops |
| Nick Matthew | The Wolf | the volley, pace, stamina; steps out on the left leg more than anyone |
| James Willstrop | The Marksman | the longest reach and the least scatter, aimed tightest to the wall; plays the percentages |
| Diego Elias | The Peruvian Puma | reach, disguise, the ball taken in short |
| Grégory Gaultier | The French General | the quickest off the mark, pace, kills and boasts |

What a profile holds: top speed and acceleration, reaction, reach, lunge and what a lunge costs, scatter (and with it how close to the side wall they aim), how readily they volley, anticipation, how much the tin weighs on a choice, pace, stamina, `hold` (disguise: up to 0.09 s on the opponent's first step, lost when the ball is scrambled back), the strokes they lean on, and the left-leg share. Playing as one gives you their legs, reach, accuracy and pace; the strokes are still yours to choose.

## Homework: the squash games that came before

- **Jonah Barrington's Squash** (New Generation Software, 1985, Spectrum / C64 / later DOS): a court seen from behind, the ball's bounce read from its shadow, four levels, and it was known for Barrington's digitised voice calling the score. Kept here: the view from behind, the shadow under the ball, and a marker who speaks the score (the browser's speech synthesis).
- **Jahangir Khan's World Championship Squash** (Krisalis, 1991, Amiga / ST / Spectrum): an isometric court, the rules applied properly (legal serves, a spin of the racket for service), three ball speeds, and a knockout in which wins improve your speed, fitness or touch. Reviews liked the pace and found the weight of shot awkward to change. Kept here: the rules, and weight of shot as the one thing a held key or a swipe's speed sets.
- **PSA World Tour Squash** (Team6 / Alternative Software, Wii, 2015): the licensed tour players, a career that grows speed, power, fitness and tactics, and a vocabulary of real shots (nicks, boasts, corkscrews, dives). Kept here: the shot vocabulary a rally is named in, the 17 inch tour tin as an option, and opponents that differ in exactly those four things.
- **Tennis Clash** (Wildlife, mobile): not squash, but the best touch control a racket game has had. Tap to move, swipe to hit; the swipe's direction is the shot's direction and its speed the power; a stamina bar you attack by moving the opponent corner to corner; matches of a few minutes. Kept here: the whole control scheme, the legs bar, and One game as a match length.
- **Solo Squash / SL Squash** (solosquash.com): the deepest squash game there is. Hold a shot key to take the racket back and let go as a ring closing on the ball turns green; the arrows aim while the key is down; timing, position and weight decide how tight or loose the ball comes out; a blue ring where to stand and an orange ring where the ball bounces; legs with a reserve that only comes back between games; nicks; and a court to the WSF's numbers. It also has lets, strokes and a video referee, postures, momentum, drills, rivals and online play. Kept here: the timing ring, the two floor rings, loose balls as the price of bad timing or a stretch, legs with a reserve, lets and strokes with the reason given, a swing with no room stopped for you, and rivals modelled on real players. Left out: the video referee, postures, momentum, drills and online play.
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
- `ai.js`: reading the ball. The flight is predicted ahead through the physics and the rules; the best contact a pair of legs can reach on it is the plan (it prefers a ball at a comfortable height, off the walls, and a volley by how aggressive the player is). The computer scores each candidate stroke by solving it, flying it, and asking the same question of its opponent from where they will be by then (`towardsT`), wrong-footed or not: how little time does this leave them, against how likely am I to hit the tin from here, and can I get out of the way of it afterwards.
- `game.js`: the match in fixed steps of 1/240 s, with no drawing in it. How loose a stroke comes out is the sum of stretch, running speed, tired legs, the incoming pace, a ball on a wall and the player's own level, less a bonus for a swing timed inside the green; looseness moves the ball off the side wall, lifts it over the tin, takes a length short and widens the scatter. A hurried arrival (less than 0.3 s in hand) costs tightness too, which is how pressure ends rallies. Players accelerate at 5.2 to 7.8 m/s² up to 4.2 to 5.2 m/s.
- `stats.js`, `statsview.js`: the match recorder, and the stats page's drawings on 2D canvases.
- `interference.js`: Rules 8 and 9 as above: the geometry of access, swing and front wall, whether a flight would hit a player, and the referee's decision as a function of what was seen.
- `players.js`: the profiles.
- `figure.js`: the jointed player (two-bone IK for legs and arms, planted feet, split step, lunge, swing). A knee bends the way its foot points, and in a lunge the hips go over the lead foot. The racket is a teardrop with an open throat, 686 mm; the old round head is kept as an option.
- `view.js`: the court, the two figures, the ball drawn at least seven pixels wide with a halo and a shadow, the markers, fading marks on the front wall, and a camera pulled back until the whole court fits whatever the screen's shape.
- `audio.js`: racket, plaster, floor, tin and shoes, synthesised, in a short bright room; the marker's calls are spoken.

## What is not in it

- Of Rule 8: fair view (8.7), further attempts (8.12), turning (8.13), excessive swings (8.10) and a stroke for a winning return prevented (8.6.7). No conduct rule either: bodies bump and nobody is warned for it. The referee is never wrong and there is no video review.
- The swing is a strip along the side wall whatever the stroke, so a cross-court swing is judged as a straight one.
- Decisions come more often between the professionals here (about one rally in four) than a referee would like.
- The ball is always warm. No warm-up, no cold ball that dies.
- One swing timing, and the computer does not read your wind-up. Disguise is a number, not something you do.
- The computer picks its strokes one move deep.
- The figures have no faces, so nobody is seen watching the ball; they turn the body to it.

## Checks

- `node --test squash.test.js interference.test.js`: 34 tests (the recorder's contacts, coverage and endings adding up, dives, a dive offered and asked for, front-wall targets, and the preview leaving the game untouched and agreeing with the shot then played among them). The court's numbers, the bounce test and restitution at pace, the ball staying in the court, backspin, strokes landing where they are aimed, every call the marker makes, the scoring to a match ball; then Rule 8 line by line and Rule 9, the fan, the swing space and access as geometry, staged positions (a loose ball with the opponent in front is a stroke; a swing with no room is a stroke; a crowded one is a let if they are clearing and a stroke if they are standing there, and the let is replayed from the same box; asking with nothing in the way loses the rally; a held-up computer asks for itself and gets a let; a ball that hits the opponent on its way to the front wall is a stroke), two bodies never closer than 0.56 m over a whole game, the profiles complete, and professionals beating the club player.
- `node smoke.js`: 58 checks (the stats page drawn after a game and fitting a phone, a double tap and the Dive button asking for a dive, turn by turn stopping for a target, drawing the path to it, and playing it among them) in headless Chromium over CDP (`cdp.js`, no dependencies), on a server bound to 127.0.0.1. Besides the first version's (no console errors, the court on screen at three sizes, keys, swipes, taps, a serve, a whole game, the menu, the demo, the precache list): the roster and a profile card, a match as Willstrop against Farag, `F` with nothing in the way losing the rally, a swing with the opponent in it stopped and given as a stroke with its rule on screen, a professional 1.1 m from the ball with the lead foot 0.5 m from it and the trailing foot behind, side on, the two players never through each other, the menu on screen whole with nothing to scroll at 390 x 844, 844 x 390 and 360 x 640, the arrows and the dropdown choosing players, the three touch profiles, and the racket option. It writes the `shot_*.png` here.
- `node tools/sim.mjs farag,coll 5`: any two profiles against each other, headless, with how rallies end (each rule that was applied, counted), and how the players moved. `human` as the first name plays through `swing()` with perfect timing (`EARLY=0.4` for a person who always swings too soon). As it stands: club against club averages 5 shots a rally, county 8, tour professional 19 (27 s); the perfect timer beats the club player 11-0 and the county player about 11-4, and loses to the professional about 4-11; the early swinger still beats the county player about 11-4.
- `node tools/league.mjs 6`: every professional against every other, one process a pairing.
- `node tools/track_stats.mjs <dir> <label>`: the movement numbers from tracked video.

![](shot_phone.png)
