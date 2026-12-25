# Git Fall

A skydiving game where your GitHub commits try to hit you.

**Play it at [gitfall.com](https://gitfall.com).**

Type a GitHub username. You jump out of a plane and fall through that person's contribution year, one week at a time. Every day with commits is a block in the sky, sized by how many there were. Dodge them, steal spare chutes from the other skydivers on the way down, and land on today.

## What's in it

- **Any year, fairly.** Each year is tuned so about half of ordinary players land, and a way through always exists. The tests check this on busy, quiet and holiday-shaped years.
- **Daily boards.** Sign in with GitHub and your run goes on today's board for that year. The server replays every run from its inputs before counting it, so a score can't be made up.
- **Fall with me.** Share a run and you get a link. Whoever opens it falls through the same year with your run right beside them, as a see-through skydiver. Links last 30 days.
- **Phones and laptops.** Arrow keys or WASD to steer, or drag on a touch screen.

## Run it

```sh
bun install
bun run dev        # the game, with the API served by the dev server
bun run test       # simulation, replay, board and calendar tests
bun run build
```

The game itself needs no keys or accounts. It reads GitHub's public contribution calendar.

### Sign-in, boards and links

These need keys. Without them the game still plays, and those parts say they aren't set up here. `.env.example` lists every variable. Put your values in `.env.local`, which is gitignored.

| Variable | What it is |
| --- | --- |
| `AUTH_SECRET` | Any long random string. It signs the session cookie and the calendar receipts. |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | A GitHub OAuth app with the callback `<your site>/api/auth/callback`. It asks for no scopes, and the token is revoked as soon as the login name is read. |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | An Upstash Redis over REST, as the Vercel Marketplace integration sets them. `UPSTASH_REDIS_REST_*` works too. |

Two shortcuts for local work:

- **No Redis needed.** Point `KV_REST_API_URL` at your dev server plus `/__redis` (for example `http://localhost:5173/__redis`) with any token, and the dev server keeps a Redis in memory.
- **No OAuth app needed.** With `AUTH_SECRET` set, open `/__sign-in?as=<login>` to sign in as anyone.

## How it works

A fall is a fixed-step simulation using exact maths, so the same year and the same inputs give the same fall on every machine. Steering is rounded to 1/64 on every 1/60 s step and recorded as a short tape. That tape is what gets posted: the server rebuilds the year, replays the tape and scores what actually happened. The same tape drives the friend's skydiver on a Fall with me link.

| Where | What |
| --- | --- |
| `src/fall.ts` | The fall itself. |
| `src/exact.ts`, `src/replay.ts` | Deterministic maths, and recording and replaying a fall. |
| `src/fair.ts` | Sizes each year's blocks and places the other skydivers so the year is fair. |
| `src/world.ts`, `src/intro.ts` | The 3D world and the plane scene (three.js, custom shaders). |
| `src/main.ts` | Screens, controls, sound and the interface. |
| `server/` | Calendar, sign-in, boards and Fall with me links. `api/` holds a thin Vercel entry point for each. |
| `art/` | Blender and Python scripts that make every model and texture in `public/art/`. Each file says how to run it. |
| `tests/` | Every year has a way through, replays match, boards and calendars behave. |

Built with three.js, Vite and Bun, deployed on Vercel.

## Credits

Built by [Samuel Urah Yahaya](https://samuelyahaya.com). Fonts: Dela Gothic One and Gabarito, both under the SIL Open Font License (licences in `public/fonts/`).
