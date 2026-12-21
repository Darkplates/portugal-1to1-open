# Portugal 1:1

Mainland Portugal, Madeira and the Azores at 1:1 scale, as a world you can walk and fly through in a
web browser. Terrain, roads, water and every building footprint come from open data; the buildings
themselves are drawn procedurally in regional styles, with bespoke models for a short list of
landmarks. The world streams in tiles around the player.

The client is plain ES modules on three.js 0.170 (loaded from jsDelivr), the server is a small Node
program with no dependencies, and there is no build step.

This is a map first. Gameplay is not the point yet.

## Requirements

- Node.js 24 or newer.
- A desktop browser with WebGL 2 and a discrete GPU. The High and Ultra settings are heavy.
- Internet access on first load, for three.js from `cdn.jsdelivr.net`.
- The baked map data (see below). The repository does not contain it.

## Run

1. Fetch the map (about 8 GB, once):

   ```
   npm run get-map
   ```

   On Windows you can double-click `tools\get-map-data.bat` instead.
2. Start the server:

   ```
   npm run serve
   ```

   On Windows, `tools\run-server.bat` does the same and picks the newest `data/tiles-vN` by itself.
3. Open <http://localhost:8080/>.

Server options: `--port` (default 8080), `--host` (default `localhost`), `--tiles DIR` (repeatable),
`--root DIR` (default `.`), `--open` (open the browser), `--preload` (add a `modulepreload` link
for every module the page can reach to `index.html`; it is meant for serving over a network, not while
editing files, because the list is computed once at startup).

The first start compiles large shaders and can sit on a simplified facade for a minute or more.

### In the game

- `W A S D` to move, `Shift` to run, `Space` to jump, click to look, `F` to drive and then fly, `T` to find a place, `M` for the map, `Esc` for settings.
- Quality (Low, Medium, High, Ultra) is in the settings menu.
- The look is chosen in the settings menu or with a URL parameter: `?look=natural` (the default on High and
  Ultra) or `?look=current` (the default on Low and Medium). Other presets include `forza`, `golden`, `anime`
  and `cinematic`; the full list is in `client/render/looks.js`.

## Map data

The baked world is about 701,000 tile files and 8 GB, so it is not in this repository. It is
published as five parts on the [map-v10 release](https://github.com/Darkplates/portugal-1to1-open/releases/tag/map-v10).

`npm run get-map` downloads the parts into `data/.download/`, checks each one by SHA-256, unpacks
them into `data/tiles-v10` and removes the downloads. A download that stops can be resumed by running
the command again. Options: `--keep` keeps the downloaded parts, `--force` unpacks over an existing
map. You need about 17 GB free while it runs.

The parts are one plain tar archive cut into pieces, so standard tools work too:
`cat portugal-tiles-v10.tar.part* | tar -xf - -C data`.

The pipeline that produces the tiles is in `pipeline/` (`osm`, `dem`, `enrich`, `bake`), with notes in
each folder's `NOTES.md` and Windows launchers in `tools/` (`bake-lisbon.bat`, `bake-all.bat`). Baking
the whole country needs the source extracts listed under "Data sources" and several hours.

## Tests

```
npm test
```

runs every `*.test.js` suite with Node's built-in runner. Tests that need the baked map, or
screenshots that are not part of this repository, skip when those are missing. One area at a time:

```
node --test "test/sky/*.test.js"
```

## Layout

| Path | What it holds |
| --- | --- |
| `client/` | The browser game: engine, rendering, buildings, sky, ocean, landscape, life. |
| `server/` | Static files, tile serving and multiplayer. |
| `shared/` | Code used by both sides and by the pipeline. |
| `pipeline/` | Turns the source data into baked tiles. |
| `tools/` | Launchers, capture and measurement scripts. |
| `test/` | Tests, one folder per area. |
| `ARCHITECTURE.md` | The design contract the modules were written against. |

## Data sources

The baked tiles are built from these sources, and the game shows the same credits:

- © OpenStreetMap contributors, Open Database License (ODbL).
- Produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH
  2014-2018 provided under COPERNICUS by the European Union and ESA.
- Direção-Geral do Território (DGT) — CAOP, parish and municipality names joined to building
  footprints, CC BY 4.0.
- Direção-Geral do Território (DGT) — COS 2025, rasterised and combined with OpenStreetMap and the
  Copernicus water mask, CC BY 4.0.
- Câmara Municipal de Lisboa — Arvoredo, CC0 1.0.
- Câmara Municipal do Porto — Identificação e Caracterização do Arvoredo do Município do Porto,
  CC0 1.0.

The tiles are a database derived from OpenStreetMap, so they are shared under the ODbL whatever
licence the code carries. three.js is MIT licensed and is loaded from the CDN, not copied here.


## Licence

The code is under the MIT licence (see `LICENSE`). The map data is a database derived from
OpenStreetMap and is under the ODbL, with the credits above.
