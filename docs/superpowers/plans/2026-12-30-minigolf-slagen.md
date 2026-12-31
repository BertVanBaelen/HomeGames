# Minigolf on strokes, with longer holes: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The fewest strokes over all holes win, and there are six more holes that are longer.

**Architecture:** The server counts strokes per ball and adds them to `scores` after every hole; total time goes in `ties`. The shared ranking gets a way to let the lowest score win. New holes are data in `holes.ts`, like the old ones; the scene learns to draw more than one mill and to look from above at a part of a long hole.

**Tech Stack:** nothing new.

**Spec:** `docs/superpowers/specs/2026-12-30-minigolf-slagen-design.md`, on top of `2026-12-27-minigolf-design.md`

## Global Constraints

- Texts in Dutch, code and comments in English. The repository is public: no email addresses, account names, local paths or secrets.
- The simulation (`ball.ts` and every `ground`) uses only `+ - * / %`, comparisons, `Math.sqrt`, `Math.min/max/abs/floor`.
- 10 strokes at most per hole (`STROKES`), 60 s after the first player is done (`LAST_MS`), countdown 3 s, scores 4 s, back from the water after 2 s, a ball rolls at most 8 s.
- Not in: 10 strokes, and the end of the hole as time.
- The other games do not change. Tests of points, of the 20 seconds and of ending early change with the rules; every other existing test keeps what it checks.
- Every task ends with `npm run typecheck` and `npm test` passing and a commit. Never read an exit code through a pipe.
- Work on branch `feat/minigolf-slagen`. Merging or pushing to `main` publishes the add-on: Bert decides.

## Review Focus

- A stop in the middle of a hole (with two, one drops out; alone, the app closes): strokes and time are right afterwards, and a shot that is put back costs nothing. (Task 1)
- The tenth stroke falls in, misses, or ends in the water: the hole is over for that player only once the ball lies still. (Task 1)
- A race against the computer saved by 0.10.0: forgotten, no `NaN` on the screen. (Task 1)
- Your stroke is refused or never arrives: the counter goes back. (Task 2)
- A ball rests on a slope or in a corner of a new hole from where no shot helps, in any version. (Task 4)

## Files

| File | What changes |
|---|---|
| `src/shared/protocol.ts` | `GolfBall.strokes`, meaning of `GolfView.left`, `scores`, `ties`, and `GolfView.fewest` |
| `src/shared/ranking.ts` | `fewest`: the lowest score first |
| `src/shared/games/minigolf.ts` | the new rules, and which holes a race gets |
| `src/shared/games/golf/{ball,holes,aim}.ts` | several mills, six holes, a weaker computer |
| `src/web/games/golf/race.ts`, `src/web/games/Minigolf.tsx` | strokes on the screen, who the camera follows |
| `src/web/Group.tsx`, `src/web/ui.tsx` | `slagen`, and the lowest score leads |
| `src/web/games/golf/{scene,extras,scenery}.ts` | several mills, the view of a long hole, shadows |
| `e2e/minigolf.test.ts`, `package.json`, `.github/workflows/ci.yml` | the new rules, and browser tests in two jobs |
| `homegames/*`, `README.md`, the design of 27 December | guide, version, notes |

---

### Task 1: The race counts strokes

**Files:** modify `protocol.ts`, `ranking.ts`, `minigolf.ts`, `ranking.test.ts`, `minigolf.test.ts`, `src/server/golf.test.ts`; in `race.ts` only what the types need.

**Produces:**

```ts
// protocol.ts
interface GolfBall { /* as now, and */ strokes: number }        // in this hole, also the one that rolls
interface GolfView { /* as now, and */ fewest: true }           // tells the ranking that the lowest score wins
// GolfView.scores: strokes by seat of the holes that are over, 0 for who left.
// GolfView.ties: ms by seat of the holes that are over.
// GolfView.left: of the 60 seconds.
// minigolf.ts
export const STROKES = 10;
interface GolfState { /* as now, and */ times: number[]; played: number }  // played: ms of this hole before the last stop
// ranking.ts
ranking(members, { scores, out, ties, fewest }: { …; fewest?: boolean }): Rank[]
```

- [ ] **Step 1: Failing tests** at the end of `ranking.test.ts` and `minigolf.test.ts`, with the helpers that are there:
  - `ranking` with `fewest`: `[12, 11, 12]` and ties `[900, 5000, 800]` gives seats 1, 2, 0 on places 1, 2, 3; who is `gone` with score 0 is not in it.
  - Two players: seat 0 gets in with its 2nd stroke. The hole goes on. Seat 1 gets in with its 1st, and then `scores` is `[2, 1]` and `ties` the moments both fell in.
  - Fewer strokes win from someone who was first in on every hole. Equal strokes: the least time wins. Equal in both: `result` is `'draw'`.
  - 60 s after the first one is done the hole ends; who is not in gets 10 strokes, also after 3 of them, and the end of the hole as time.
  - The 10th stroke: falls in → 10 strokes and `place` set; misses → no more shots (`move` is null), done when the ball lies still; in the water → done after `free`. When nobody else plays any more, the hole ends at that moment.
  - The first one to be done starts the 60 s, also when that one ran out of strokes.
  - `resume` during play: a ball put back costs no stroke, a ball that ran out during the stop does, and a ball that fell in counts. `ties` afterwards is the time before the stop plus the time after it.
  - Every version plays all its holes: a race where one player leads by 20 strokes goes on to the last hole.
  - Who leaves has 0 in `scores` and `ties`; the strokes of the others stay.
  - A state without `times` (from 0.10.0) in `readSolo(JSON.stringify(…))` gives null.
- [ ] **Step 2: Run them:** `npx vitest run src/shared` fails on these only.
- [ ] **Step 3: Build it.** `hit` adds a stroke. `shoot` refuses from `STROKES` on. A player is done with `place !== null`, or with all strokes used and `free(ball)` reached; the second is an event of its own in `soonest`. `settle` ends the hole when nobody is left who is not done. `score` adds strokes and times. `further` always goes to the next hole until there is none. `resume` adds the time played to `played` and takes back the stroke of a ball it puts back. The points and the check for an early end go away.
- [ ] **Step 4: Bring the old tests along:** points, 20 s, `ties` and ending early follow the new rules. The other tests keep their checks. In the report: a list of every existing assertion that changed, and why.
- [ ] **Step 5:** update the texts in `TYPES`: Klassiek `Drie holes. Wie de minste slagen nodig heeft, wint.` The three others stay.
- [ ] **Step 6:** `npm run typecheck`, `npm test`, commit.

### Task 2: Strokes on the screen

**Files:** modify `race.ts`, `Minigolf.tsx`, `Group.tsx`, `ui.tsx` (`Scores`), and tests `race.test.ts`, `Group.test.ts`.

**Consumes:** Task 1. **Produces:** `Told` with `strokes: number` (yours, with a shot nobody confirmed yet), `best: Seat | null` (fewest strokes of this hole, then who was in first; null when nobody is in), `ties: number[]`, `fewest: true`; `Scores` gets `fewest?: boolean`.

- [ ] **Step 1: Failing tests:**
  - Your shot counts at once; when the server never confirms it, the count goes back after `ANSWER_MS`.
  - Nothing on the screen tells the strokes or time of a hole before all balls of it lie still: `scores`, `ties` and `best` change together.
  - After the 10th stroke `can` is false, and the line says `Je 10 slagen zijn op`.
  - With two and against the computer, the camera goes to the other ball once you are done, and stays with yours after the hole.
  - `Line`: `Slag 3 van 10` when you may hit, `Je bal rolt`, `In het water!`, `Binnen in 1 slag`, `Binnen in 4 slagen`. While the 60 s run and you still play: `Slag 3 · nog 42 seconden`, with the rounded text for a screen reader as now.
  - `Scores` with `fewest` and `[11, 12]`: the crown is on seat 0 and the line says `Jij staat voor met 11-12`; without it nothing changes for the other games.
  - `Everyone`, `Standing` and `Podium` say `1 slag` and `11 slagen`.
- [ ] **Step 2: Build it.** The banner after a hole names `best` with its strokes, `Jij: 3 slagen`. A tie on strokes at the end that time decided shows in the status line: `Evenveel slagen, maar sneller` for who won, `Evenveel slagen, maar trager` for who lost by it.
- [ ] **Step 3: Look at it** in a browser at 320×568, 375×667 and 844×390: the race, after a hole, and the end, for two and for five. No text cut off, no scrolling. Pictures in the workspace of this plan.
- [ ] **Step 4:** `npm run typecheck`, `npm test`, commit.

### Task 3: Room for long holes, with Slang and Dubbele molen

**Files:** modify `ball.ts`, `holes.ts`, `minigolf.ts` (which holes), `scene.ts`, `extras.ts`, `scenery.ts` and their tests.

**Produces:** `Hole.gates?: { wall; every; shut; late?: number }[]` instead of `gate` (`late` shifts it in ms), `Hole.long?: true`, and in `TYPES` `long: number`: 1, for Lang 3.

- [ ] **Step 1: Failing tests:** a race of every version has its number of holes without doubles and at least `long` long ones, in 200 draws; every hole turns up; two gates shut independently, and `late` shifts one; `without`, `decks` and the sails work for both mills.
- [ ] **Step 2: `slang`**, about 34 m, 3 wide, walls 0.4: straight from (0, 0) to (6, 0), half a circle around (6, -2.5), back to (0, -5), half a circle around (0, -7.5), and on to the cup at (6, -10). The outside of both curves is 1 high, built like `curve`. The straight parts need 2 m between them, so move the lines apart where the walls would touch.
- [ ] **Step 3: `dubbele-molen`** (`Dubbele molen`), about 25 m, 5 wide: a mill at z = -7 with its opening at x = -1.2 and one at z = -16 with its opening at x = 1.2, `every` 1500 and 2100, `shut` 600 and 800. No straight shot goes through both.
- [ ] **Step 4: The view.** From above, `calm` and "minder beweging" show the whole hole while loading and counting down. During play they show at most 16 m along the screen, around your ball and gliding with it; short holes stay exactly as they are. The normal camera starts along the way, also when that is not towards -z.
- [ ] **Step 5: Shadows and speed.** The light covers a long hole from end to end, with nothing cut off, and no visible blocks. Measure triangles and ms per picture against `bocht`; report both. More than twice the triangles needs a coarser grass where the ground is flat.
- [ ] **Step 6: Look at it** from the start, halfway and at the cup, at 375×667 and 844×390, with the normal and the calm camera, on both holes and on `molen`.
- [ ] **Step 7:** the tests that run over all of `HOLES` pass for the new ones; for a long hole `a good player needs a few shots` allows 6 and `the computer gets in` an average of 7. `npm run typecheck`, `npm test`, commit.

### Task 4: Four more holes, and a computer you can beat

**Files:** modify `holes.ts`, `aim.ts`, `aim.test.ts`, and the drawing only where a hole needs it.

Exact numbers may move to make a hole play well; what makes it special may not. Report the final ones.

- [ ] **Step 1: `terrassen`**, about 27 m, 5 wide: levels of 1.6, 0.8 and 0, each 7 m long, with a slope of 2 m between them. A wall closes each slope except for 2 m, first on the left and then on the right.
- [ ] **Step 2: `eilanden`**, about 27 m, 4 wide: like `schans`, twice. Gaps of 2 and 1.5 m, 8 m of grass between them, and a last island 6 wide with the cup off the middle. In every version both jumps can be made from a ball that lies still.
- [ ] **Step 3: `kloof`**, about 28 m: a path 2 wide without walls, with two bends of about 40° and two places of 4 by 4 to rest. It is a little hollow, so a ball that is hit softly stays on it. Not a bridge: `decks` finds nothing.
- [ ] **Step 4: `bergpas`**, about 38 m, 3.5 wide, walls 0.4: up in two steps of 0.75 over 2.5 m, each with 3 m level behind it, half a circle at the top, down again and a green of 6 by 6. A ball that does not make a step rolls back to the level part before it, not to the start, also on `ijs`.
- [ ] **Step 5: Nowhere stuck.** Test for every hole and version: from 200 places where a ball came to rest, `aim` finds a shot that brings it nearer to the cup, or in. It takes at most a minute for all together; run the holes as separate tests.
- [ ] **Step 6: The computer.** Change `wobble` (and `tries` if needed) until it needs about 3 strokes on the six short holes and about 5 on the long ones on `klassiek`, and gets in within 10 in at least 97% of 200 tries per hole and version. Put the measured table in the report. Aiming stays below 20 ms on average here.
- [ ] **Step 7: Look at all four** like in Task 3.
- [ ] **Step 8:** `npm run typecheck`, `npm test`, commit.

### Task 5: Browser tests, guide and version

**Files:** modify `e2e/minigolf.test.ts`, `package.json`, `.github/workflows/ci.yml`, `homegames/{config.yaml,DOCS.md,CHANGELOG.md}`, `package-lock.json`, the design of 27 December.

- [ ] **Step 1: Browser tests.** Races to the end play short holes, chosen in the test, so they take no longer than now. One new test opens every long hole with the normal and the calm camera, looks whether something is drawn and hits once. The end of a race with two checks the strokes on both devices.
- [ ] **Step 2: Two jobs.** `e2e` becomes `e2e:rest` and `e2e:3d`, and `npm run e2e` still runs both, one after the other. In `ci.yml` they run in two jobs at the same time, each with its own build, and publishing needs both. Every e2e file runs exactly once.
- [ ] **Step 3: Four cores.** Both parts three times with four cores, exit code 0. Report the times.
- [ ] **Step 4: Texts.** `DOCS.md`: section Minigolf and the table of versions follow the new rules. The parts of the design of 27 December that this replaces point to the new one. Version: the next minor after what `origin/main` has then (0.11.0 now), in every place, with a section in `CHANGELOG.md`:
  - `Minigolf telt nu slagen: wie over alle holes samen de minste slagen nodig heeft, wint. Bij evenveel slagen wint de snelste.`
  - `Iedereen mag de hole uitspelen. Zodra de eerste klaar is, heeft de rest nog 60 seconden.`
  - `Zes nieuwe, langere banen: Slang, Terrassen, Eilanden, Dubbele molen, Kloof en Bergpas.`
- [ ] **Step 5:** `npm run typecheck`, `npm test`, `npm run build`, `npm run e2e`, commit. Then a review of the whole branch, and Bert decides about `main`.
