# Neon Precinct / OpenRA Touch

Play in the browser: **[https://neonprecinct.github.io](https://neonprecinct.github.io)**

Android APK (v0.3.1): **[OpenRA Touch 0.3.1](https://github.com/neonprecinct/openra-touch/releases/tag/v0.3.1)**

This is a static WebAssembly build of [OpenRA](https://www.openra.net) Touch. The game picker opens first, with Red Alert, Tiberian Dawn, Dune 2000, and Neon Precinct. Neon Precinct is an original mod (Metro Police vs The Hackers) and its assets are included, so it plays with no extra download.

The page is a [.NET 10](https://dotnet.microsoft.com/) browser-wasm build (`bleed-20261017`). It does not use threads or `SharedArrayBuffer`, so it does not need cross-origin isolation headers.

## Screenshots

The game picker is the OpenRA Touch start screen. The match is a 1920×1080 capture of the 0.3.1 desktop build with the touch bar on, over Neon Precinct's city blocks.

![OpenRA Touch game picker, with Red Alert, Tiberian Dawn, Dune 2000, and Neon Precinct](docs/screenshots/game-picker.png)

![Neon Precinct 0.3.1 match with city blocks and the touch bar](docs/screenshots/neon-match.jpg)

**Red Alert**

![Red Alert skirmish: construction yard, power plant, barracks, and rifle infantry, with the touch bar](docs/screenshots/red-alert.jpg)

**Tiberian Dawn**

![Tiberian Dawn skirmish: construction yard, airstrip, and aircraft, with the touch bar](docs/screenshots/tiberian-dawn.jpg)

**Dune 2000**

![Dune 2000 skirmish: construction yard and wind trap, with the touch bar](docs/screenshots/dune-2000.jpg)

## What installs from this site

| Game | On this site |
|---|---|
| Neon Precinct | Plays immediately. Art, audio, and music in `data/neonprecinct.bin` are original. |
| Red Alert, Tiberian Dawn, Dune 2000 | The mod and engine files are included. The freeware game data is not in the repository. Quick Install downloads it through the hosted proxy below and stores it in the browser (IndexedDB). |

No Command & Conquer, Red Alert, or Dune 2000 disc data, ROMs, or cutscene videos are in this repository. The proxy only forwards the official OpenRA mirror list and package URLs. It does not keep a copy.

Running `python3 serve.py` on your own machine still installs that freeware content on the machine running the server, then hands the files to the browser. See `README.txt`. When `serve.py` is the page you opened, the game uses its same-origin `/proxy` instead of the hosted worker.

### Content proxy

Quick Install on the hosted site uses a Cloudflare Worker deployed from [`proxy-worker.js`](proxy-worker.js):

`https://openra-proxy.nathansurvivor007.workers.dev/?url=`

That value is `CONTENT_PROXY_BASE` in [`main.js`](main.js). It has to end with `?url=`. The game appends the mirror or package URL. The package hosts do not send `Access-Control-Allow-Origin`; the worker fetches them and adds that header. `serve.py` is detected first and keeps local `/proxy?url=` when you run the page from it.

## Files

GitHub Pages serves this repository's default branch (`main`) from the root. `.nojekyll` is here so Jekyll does not hide `_framework/`. Every file is under GitHub's 100 MB limit (largest is `_framework/dotnet.native.kkgg51at8a.wasm`, about 42 MB), so nothing is split or stored with Git LFS. Pages would not serve LFS objects anyway.

The runtime loads the plain `.wasm` and `.js` files named in the boot config inside `_framework/dotnet.js` (relative to `_framework/`). The `.wasm.br` and `.wasm.gz` copies are the publish output; this build does not request them. `data/*.bin` packs are fetched as `application/octet-stream` and unpacked in the page.

## Credits and license

OpenRA is free software under the [GNU General Public License, version 3](https://www.gnu.org/licenses/gpl-3.0.html). Copyright (c) The OpenRA Developers and Contributors. Upstream source: [OpenRA/OpenRA](https://github.com/OpenRA/OpenRA).

This browser build reports version `bleed-20261017` and assembly revision `e384755e08e6760d366dc2c3af5fb1cba02ac4b1`. The corresponding source for this port is [neonprecinct/openra-touch](https://github.com/neonprecinct/openra-touch/tree/neonprecinct-wasm) (`neonprecinct-wasm`; also `openra-touch` and `neonprecinct`).

Neon Precinct's sound effects and soundtrack are original and dedicated to the public domain under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). See the audio credits shipped inside the mod. Red Alert, Tiberian Dawn, and Dune 2000 remain the work of their original authors; this site only ships the GPL OpenRA mods for them, not their game data.
