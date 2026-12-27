# Four concepts for a pocket puzzle

Run `bun run dev`, then open http://localhost:4173.
To play on your phone over your own Wi-Fi, run `bun run phone` and open the address it prints.

## What Threes teaches

- **Fix the rules, don't add features.** Walls, arrows, a monster and power-ups were all built and cut. Vollmer said they treated "the symptom of 'this is a boring game'" and not its cause. ([making of Threes](https://www.pocketgamer.biz/feature/58813/fighting-the-monsters-the-making-of-threes/))
- **Mechanical play must lose.** Its makers call 2048 broken because a script repeating a few swipes can beat it. ([design emails](http://asherv.com/threes/threemails/))
- **Let people feel a move before making it.** Dragging in Threes shows what will merge, but not where the next card lands. (same emails)
- **New things should be a surprise.** Meeting each new character is part of the reward. (same emails)
- **The player sets the pace.** The target was 30 seconds to 15 minutes, with no timer. (same emails)

So every concept here has one gesture, no timer, visible upcoming pieces, and saves after every move.

## The concepts

| | Nest | Drift | Poise | Clack |
|---|---|---|---|---|
| Gesture | Drag and drop a bowl | Press, preview, release | Hang a weight | Stand, then flick |
| Thinking | Sorting and space | Cause and effect | Small sums and nerve | Path planning |
| Look | Glazed ceramics on clay | Koi pond, lotus flowers | Sheet-metal mobile, hard sun | Cream dominoes on cobalt |
| Tension | Small bowls plug spots | The pond fills | Bank now or build higher | Three flicks |

**Nest.** A bowl fits an empty spot or any larger bowl. Three of one glaze ring, clearing the spots beside them. Rings in a row multiply; finishing a mixed set breaks the streak. New glazes arrive at 12 and 40 sets.

**Drift.** A dropped pad sends its neighbours gliding until something stops them. A pad that reaches its twin merges, and so does a twin pinned against the pad pushing it. Each bloom ripples again, so chains happen. There are nine forms to discover.

**Poise.** Pull is holes (weight) times beads (distance). When the arm is level it banks shapes squared times total weight, so a full arm is worth far more than a quick one. Tipping too far, or filling every hook without levelling, costs one of three tries.

**Clack.** Each domino falls the way it points and knocks the next; red ones split both ways. A run scores its length squared. A long enough run doesn't use up a flick.

## Does skill matter?

Bots played each game (`bun run sim`). Minutes assume 2.5 to 4 seconds a move, which is a guess until real people play.

| Median game | Random | Looks one move ahead | Plans with visible pieces | Median score, random to best bot |
|---|---|---|---|---|
| Nest | 14 moves, 0.7 min | 36 moves, 1.8 min | 70 moves, 3.5 min | 0 to 830 |
| Drift | 84 moves, 3.5 min | 195 moves, 8.1 min | 239 moves, 10 min | 3,248 to 28,596 |
| Poise | 17 moves, 1.1 min | 32 moves, 2.1 min | 163 moves, 10.9 min | 0 to 7,920 |
| Clack | 47 moves, 2.0 min | 152 moves, 6.3 min | not tested | 94 to 947 |

Drift's first rules failed this test: planning barely beat random play. Letting pads glide, and letting pinned twins merge, fixed it.

## Similar games

This was a quick search, not a full clearance check.

- **Drift:** found nothing with the push-and-glide rule. Plenty of hex merge games exist.
- **Poise:** [Levers](https://apps.apple.com/us/app/levers/id326698939) is a balancing toy with a different aim.
- **Nest:** nesting-doll games such as [Doll Sort](https://apps.apple.com/us/app/doll-sort/id6452015019) are common, but level-based.
- **Clack:** [Dash Domino](https://apps.apple.com/us/app/-/id6745000062) and [Topple](https://play.google.com/store/apps/details?id=hdd.dev.adeiya) are the closest, and appear to be set puzzles rather than endless.
- **Dropped:** a turning-rings game, because [Orbit Bloom](https://nycgio.itch.io/orbit-bloom) already does it.

## Not tested yet

- A real iPhone: touch feel, frame rate and battery.
- Haptics. Safari on iPhone doesn't offer vibration to web pages; a native build would use Core Haptics.
- Real people. Bots measure depth, not fun.
