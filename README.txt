OpenRA Touch - WebAssembly build (Neon Precinct + Red Alert, Tiberian Dawn, Dune 2000)

Run it:
  1. Unzip, then cd into the folder.
  2. python3 serve.py            (or: python3 serve.py --local   to listen on 127.0.0.1 only)
  3. Open http://localhost:8080 in desktop Chrome/Chromium or Firefox.
  Optional port: python3 serve.py 9000

The game chooser opens first. Neon Precinct is bundled and plays right away.

Red Alert / Tiberian Dawn / Dune 2000 contain only the GPL engine and mod files - no EA content.
  * If you already have OpenRA installed with content (e.g. ~/.config/openra/Content/ra, ~/.openra/Content,
    ~/Library/Application Support/OpenRA/Content or %APPDATA%\OpenRA\Content), serve.py hands it to the
    browser directly - no download.
  * Otherwise the game opens its content installer: choose Quick Install. serve.py downloads the package from
    the official OpenRA mirror list, checks its SHA1, unpacks it into ./openra-content/ next to serve.py, and the
    browser copies the files in. They are kept in the browser (IndexedDB), so this happens once.

serve.py has to be used (not file://): it sends the COOP/COEP headers, runs the content installer, and provides
/proxy?url= for anything else the game fetches (news, mirror lists). Without --local it listens on 0.0.0.0, so
anyone on your LAN can use that proxy.

Campaign missions and Lua map scripts work (Singleplayer > Missions in RA, TD and D2K; shellmaps animate).

Speed: the game chooser has a "Render resolution" option (100/80/67/50%). Lower values render fewer pixels and
scale the picture up, which helps a lot on slow or software-rendered GPUs. Below about 67% the menus get
cramped. You can also open http://localhost:8080/?scale=0.67 . The choice is remembered.

Known limits: only tested in headless desktop Chromium (software GPU). Audio, Firefox, mobile browsers and
real-GPU speed have not been tested yet.
