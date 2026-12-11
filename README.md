# Neon Precinct / OpenRA Touch

Play in the browser: **[https://neonprecinct.github.io](https://neonprecinct.github.io)**

This is a static WebAssembly build of [OpenRA](https://www.openra.net) Touch. The game picker opens first, with Red Alert, Tiberian Dawn, Dune 2000, and Neon Precinct. Neon Precinct is an original mod (Metro Police vs The Hackers) and its assets are included, so it plays with no extra download.

The page is a [.NET 10](https://dotnet.microsoft.com/) browser-wasm build (`bleed-20261017`). It does not use threads or `SharedArrayBuffer`, so it does not need cross-origin isolation headers.

## What installs from this site

| Game | On this site |
|---|---|
| Neon Precinct | Plays immediately. Art, audio, and music in `data/neonprecinct.bin` are original. |
| Red Alert, Tiberian Dawn, Dune 2000 | The mod and engine files are included. The freeware game data is not. Quick Install fetches the OpenRA mirror list (that part works) and then the package zip. Those mirrors do not send `Access-Control-Allow-Origin`, so the browser blocks the zip and the install stops. |

No Command & Conquer, Red Alert, or Dune 2000 disc data, ROMs, or cutscene videos are in this repository.

Running `python3 serve.py` on your own machine still installs that freeware content: it downloads the packages itself and hands them to the browser. See `README.txt`.

### Making Quick Install work on the hosted site

Deploy [`proxy-worker.js`](proxy-worker.js) as a free [Cloudflare Worker](https://developers.cloudflare.com/workers/) (a free account; nothing else). Then set the one constant at the top of the proxy block in [`main.js`](main.js):

```javascript
const CONTENT_PROXY_BASE = "https://<your-worker>.workers.dev/?url=";
```

The value has to end with `?url=`. The game appends the mirror or package URL, the same way `serve.py`'s `/proxy?url=` works. Leave the constant empty to keep the direct in-browser attempt.

## Files

GitHub Pages serves this repository's default branch (`main`) from the root. `.nojekyll` is here so Jekyll does not hide `_framework/`. Every file is under GitHub's 100 MB limit (largest is `_framework/dotnet.native.kkgg51at8a.wasm`, about 42 MB), so nothing is split or stored with Git LFS. Pages would not serve LFS objects anyway.

The runtime loads the plain `.wasm` and `.js` files named in the boot config inside `_framework/dotnet.js` (relative to `_framework/`). The `.wasm.br` and `.wasm.gz` copies are the publish output; this build does not request them. `data/*.bin` packs are fetched as `application/octet-stream` and unpacked in the page.

## Credits and license

OpenRA is free software under the [GNU General Public License, version 3](https://www.gnu.org/licenses/gpl-3.0.html). Copyright (c) The OpenRA Developers and Contributors. Upstream source: [OpenRA/OpenRA](https://github.com/OpenRA/OpenRA).

This browser build reports version `bleed-20261017` and assembly revision `e384755e08e6760d366dc2c3af5fb1cba02ac4b1`. The corresponding source for this port is on the [`source` branch](https://github.com/neonprecinct/neonprecinct.github.io/tree/source).

Neon Precinct's sound effects and soundtrack are original and dedicated to the public domain under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). See the audio credits shipped inside the mod. Red Alert, Tiberian Dawn, and Dune 2000 remain the work of their original authors; this site only ships the GPL OpenRA mods for them, not their game data.
