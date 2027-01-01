# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

A 3D map of Amsterdam: Django 5.2 + PostGIS backend, React 19 + TypeScript + Vite + Tailwind 4 + MapLibre GL 6 frontend. `README.md` covers setup and how seasons and species work. `FEATURES.md` mostly analyses the reference site ovnl.app and holds the roadmap; most of what it describes is not built here, so check the code. The interface is English only.

## Commands

The database and backend run in Docker (GeoDjango needs GDAL); the frontend runs on the host.

```bash
# From the repository root
docker compose up -d                 # backend on :8000, PostGIS on :5433; migrates on start
docker compose up -d --build         # after changing backend/requirements.txt
docker compose exec backend python manage.py import_trees     # fill or refresh the trees, 1-2 minutes
docker compose exec backend python manage.py makemigrations
docker compose exec backend python manage.py test             # all backend tests
docker compose exec backend python manage.py test core.tests.TreesApiTests.test_binary_layout   # one test

# From frontend/
npm run dev      # http://127.0.0.1:5173, proxies /api to Django
npm run build    # type check (tsc -b) and bundle
npm run lint     # oxlint
```

The frontend has no tests. All Docker files are development only.

## Architecture

### Tree data, from register to screen

1. `import_trees` downloads the city's CSV, works out each tree's `kind` (colours through the year) and `form` (shape, leaves, bark) with the rules in `backend/core/species.py`, and replaces the whole `Tree` table in one transaction.
2. `/api/trees/` (`backend/core/views.py`) sends all trees at once in a custom binary format, sorted by a 64 x 64 grid.
3. `useTrees` fetches it once per visit. `decodeTrees.ts` finds the runs of trees per grid cell, and the same buffer goes to the GPU unchanged.
4. `services/trees/` draws it: `treeLayer.ts` (MapLibre custom layer, animations) → `treeRenderer.ts` (WebGL2 instancing, picks visible cells, a model per distance from `MODELS`) → `treeShaders.ts`. `treeModel.ts` and `treePictures.ts` generate the models and textures in code; there are no asset files.

### Buildings, from 3DBAG to screen

No backend: the browser loads 3D Tiles (glTF with meshopt compression) from `data.3dbag.nl`. In `services/buildings/`:

1. `tileIndex.ts` lists the tiles in the map area, `tileLoader.ts` downloads them, and `buildingWorker.ts` runs `readTile.ts`, which turns a tile into a compact mesh on the flat map. `findWalls.ts` joins its triangles into whole walls and measures them, with a style from `data/wallStyles.ts`; `findRoofs.ts` does the same for roof faces. `splitMesh.ts` sorts the triangles by city block and importance.
2. `roofPhotos.ts` keeps the PDOK photo around the map centre in one texture, a layer per zoom level.
3. `buildingLayer.ts` (MapLibre custom layer) → `buildingRenderer.ts` (picks tiles and blocks, GPU memory) → `buildingShaders.ts`, with two programs: near, which draws windows, doors and roof tiles from those measurements, and far, with one colour per face. Shared colour code goes in `colourSource`, or the change from near to far shows. The photo only colours roof faces and shows through on large roofs.

`camera.ts` and `webgl.ts` in `services/` are shared with the trees and the ground.

### Ground (streets, parks, water), from BGT to screen

No backend: the browser loads vector tiles of the BGT, the national large-scale map, from PDOK. They exist at zoom 17 only, so the ground is drawn up to `RADIUS` from the map centre and fades into the aerial photo. In `services/ground/`:

1. `groundLoader.ts` downloads the tiles and `groundWorker.ts` runs `readGround.ts`, which makes one flat mesh per tile. `classify.ts` turns the Dutch BGT properties into a surface from `data/surfaces.ts`.
2. There is no depth: triangles are in painting order (`PAINT`, per BGT level, so bridges cover water). Kerbs, quays and the shade along buildings are strips around a polygon, partly covered by what is painted later.
3. `groundLayer.ts` (MapLibre custom layer) → `groundRenderer.ts` → `groundShaders.ts`. `groundPatterns.ts` draws the textures in code, in the worker because it is slow.
4. Footprints of buildings are left open, so the photo shows there when buildings are off.

### Day and night

`data/daylight.ts` has a `Light` for day, dusk and night; `services/daylight.ts` mixes them by the height of the sun. All layers read the same `Lighting` object, so they change together; `skyLayer.ts` asks for the frames. In `services/light/`:

1. `skyLayer.ts` darkens the aerial photo and draws stars and the moon. It goes below the empty `HAZE_LAYER`, because MapLibre draws its haze after the last layer of its own.
2. Lamp posts come from the BGT tiles: `readGround.ts` → `groundRenderer.ts` → `streetLamps.ts`. `lampLayer.ts` draws them into the lamp map, a small texture of the area around the map centre, in `prerender`; it also draws the posts (`lampModel.ts`, always) and their glow (in the dark), after all other layers.
3. `lightShader.ts` has `lightAt`, which the ground, building and tree shaders multiply their daytime colours with. It uses texture unit 2. Lit windows are in `wallColour`, and as an average in `averageGlow` for far buildings.

### Weather

`data/weather.ts` has the `Conditions` per button; `services/weather.ts` gets the live ones from Open-Meteo (no backend), through `useLiveWeather`. `withWeather` in `services/daylight.ts` works them into the `Light`, so every layer gets them through `Lighting`.

- `lightShader.ts` has the shared shader parts: `sunlightOn`, `SNOW`, and `hazeSource` with `inHaze`, for fragment shaders only. Every layer must put its final colour through `inHaze`; `skyLayer.ts` does it for the photo and sets `lighting.reach`, so it must stay the first layer.
- Falling rain and snow are on a separate 2D canvas (`precipitation.ts`), so that they do not repaint the map.

### Things that must change together

- **Kinds and forms** are numbered by position: `TreeKind`/`TreeForm` in `species.py` match the array order in `frontend/src/data/treeKinds.ts` and `treeForms.ts`. Only add at the end of both, up to number 15 (they share one byte). A new kind also needs a look in every season in `data/seasons.ts`.
- **Species rules**: the first match wins, so exceptions go before their genus. Run `import_trees` again after changing them, since the results are stored in the table.
- **Binary format**: the view and its docstring, `decodeTrees.ts` (including the grid constants), the attributes in `treeRenderer.ts` and the decoding in `treeShaders.ts`.
- **Map area**: `MAP_BOUNDS` in `views.py` and `frontend/src/data/mapBounds.ts`.
- **Building vertices**: the layout at `VERTEX_BYTES` in `readTile.ts` and the attributes in `buildingRenderer.ts`. The table of walls and roofs: `faceTable.ts`, `findWalls.ts`, `findRoofs.ts` and the shaders. Window columns are counted in both `topsPerColumn` and `wallColour`.
- **Ground vertices**: the layout at `VERTEX_BYTES` in `readGround.ts` and the attributes in `groundRenderer.ts`.
- **Ground tint**: `tint` in `buildingShaders.ts` repeats MapLibre's raster sums for the properties in `GroundLook`.
- After changing the format or the area, raise the version in `trees_etag`, or browsers keep using their cached copy.

### Map and state

- `MapView.tsx` creates the map once; React never re-renders it. It subscribes to the Zustand store (`store.ts`) and applies changes to the map directly. Buttons only change the store.
- Switching base map calls `setStyle`, which removes custom layers, so they are added again on `style.load`. Keep `diff: false`, or that event may not fire.
- The ground is added first, under everything. Buildings are added before the trees, because the edges of leaves blend with what is already drawn.
- The ground, buildings, trees, season tints, time of day and weather belong to the Realistic view only, recognised by its `aerial` source.
- Backend data goes through `services/api-client.ts` and a React Query hook in `hooks/`; components never fetch by themselves. `services/` contains no React.

### WebGL constraints

- Every form must have the same number of cards, so that a grid cell needs only two draw calls (shadows, trees) whatever its species.
- MapLibre shares the GL context and leaves pixel-store settings changed; call `resetPixelStore` before uploading textures.
- Give an `int` uniform that both shaders use a precision (`uniform highp int`), or the program does not link. An error in `onAdd` leaves out all later layers without a clear message.
- In the vertex shader, assign `v_colour` once. Overwriting it in an `if` turns branches magenta on older Intel graphics.
- Animations respect `prefersReducedMotion()` in `services/motion.ts`.
