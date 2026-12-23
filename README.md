# Git Fall

A skydiving game where your GitHub commits try to hit you.

Type a GitHub username. You jump from a plane and fall through that person's last year, one week at a time. Every day with commits is a block in the sky, sized by how many there were. Dodge them, steal spare chutes from the other skydivers, and land on today.

## Run it

```sh
bun install
bun run dev      # http://localhost:5173
bun run test     # simulation and calendar tests
bun run build
```

No keys or accounts are needed. The game reads GitHub's public contribution calendar through `api/calendar.ts` (a Vercel function; the dev server serves the same handler).

## Where things are

- `src/fall.ts`: the fall itself. A fixed-step simulation, so the same year and the same inputs give the same fall. `tests/` checks every year has a way through.
- `src/world.ts`: the 3D world (three.js, custom shaders).
- `src/main.ts`: screens, controls, sound and the interface.
- `art/`: Blender and Python scripts that make every model and texture in `public/art/`. Each file says how to run it.

## Credits

Built by [Samuel Urah Yahaya](https://samuelyahaya.com). Fonts: Dela Gothic One and Gabarito, both under the SIL Open Font License (licences in `public/fonts/`).
