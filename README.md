# Gloamreach

A first-person 3D fantasy RPG for Windows. Explore a valley around the lantern-lit village of Hearthmere, with forests, a lake, a quarry and a haunted barrow. Fight wolves, ghouls, skeletons and the Ashen Warden with sword and spells. Train seven skills, collect randomised loot and legendaries, spend points in a passive tree, and forge your own gear.

**Download:** the newest `Gloamreach-Setup-<version>.exe` is on the [Releases page](https://github.com/Chogro/gloamreach/releases/latest). The game updates itself after that.

The installer is not code-signed, so Windows shows "Windows protected your PC" the first time. Click **More info**, then **Run anyway**.

## Controls

| Key | Action |
| --- | --- |
| W A S D | Move (Shift to sprint, Space to jump) |
| Mouse | Look. Left-click to swing, right-click for Firebolt |
| F | Power attack |
| 1 – 5 | Firebolt, Frost Nova, Earthsplitter, Mend, Stormlash |
| Q / R | Drink a Healing / Mana Draught |
| E | Talk, loot, chop trees, mine ore, open chests |
| Tab | Open or close your hero, skills, passive tree, journal and map |
| Esc | Pause and settings (graphics quality, mouse, sound) |
| F11 | Full screen |

## How it is built

The game is developed in `../Gloamreach` and shared with its claude.ai version. It is plain ES modules (`src/*.js`) on top of [Three.js](https://threejs.org) r165, with no build step. `npm run sync` copies it into `web/` and swaps the claude.ai version's CDN copy of Three.js for the one in `node_modules`, so the app plays offline. `web/` is kept in the repository, so it always holds the game as last built.

The app serves `web/` from `app://gloamreach/`, since browsers will not load ES modules from `file://` pages. Saves are kept in the app's local storage, under `%APPDATA%\Gloamreach`.

## Commands

- `npm start`: run the game from source.
- `npm run dist`: build the installer into `dist/`.
- `npm run icon`: redraw `build/icon.png` from the game's own emblem (`../Gloamreach/src/icon.js`).
- `npm run release -- [patch|minor|major] "What changed"`: raise the version, build, push the source and publish a GitHub release.
- Development check: `GL_SHOT=shot.png npx electron .` saves a picture of the title screen and quits. Add `GL_PLAY=1` to start a game first. It runs with a throwaway data folder, so it never touches real saves.

## How updates reach players

Each installed copy checks this repository's GitHub releases when it starts and every 30 minutes. A new version downloads in the background. The title screen then offers "Restart to update", and the update installs anyway when the game is closed.

The repository must stay public, so installed copies can download updates without a password. Releasing needs the GitHub CLI, signed in with `gh auth login`.

Three.js is MIT licensed; its licence ships in `web/vendor/three/LICENSE`.
