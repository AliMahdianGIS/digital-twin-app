# Digital Twin Amsterdam

A live 3D map of Amsterdam, inspired by [ovnl.app](https://ovnl.app/).
Currently: a Django backend with a PostGIS database and a React frontend showing a 3D MapLibre map of Amsterdam with its streets, parks, water, buildings and registered trees.

See [FEATURES.md](FEATURES.md) for the full feature reference.

## Project structure

```
backend/    Django 5.2 project (config/ = settings and URLs, core/ = first app)
frontend/   React + TypeScript + Vite + Tailwind CSS app with MapLibre GL JS
docker-compose.yml       Development only: PostGIS database and backend
backend/Dockerfile.dev   Development only: backend image used by docker-compose.yml
```

### Frontend structure

In `frontend/src/`:

```
main.tsx      Providers: React Query and React Router
routes.tsx    Which page belongs to which URL
store.ts      Zustand store with the choices made in the interface (map style, season, streets, buildings and trees on/off)
pages/        One component per route, shown inside Layout; pages only arrange components
components/   Everything on screen; reads the store and the hooks directly, one component per file
hooks/        One React Query hook per backend resource, such as useTrees
services/     Code without React: api-client.ts (Axios), season.ts (calendar), ground/, buildings/ and trees/ (WebGL drawing)
entities/     Types of the data from the backend
data/         Fixed data, such as the base map styles, the surfaces of the ground, the kinds and forms of trees and the look of each season
```

Backend data goes through `services/api-client.ts` and a hook in `hooks/`; components never fetch by themselves.

## Requirements

- Docker Desktop (runs the database and the backend)
- Node.js 20+ (tested with 24)

## First-time setup

With Docker Desktop running, from the project folder:

```powershell
docker compose up -d --build                                  # database on port 5433, backend on 8000
docker compose exec backend python manage.py import_trees     # load the trees, one to two minutes

cd frontend
npm install
```

The backend runs in Docker because PostGIS support in Django needs the GDAL library, which is awkward to install on Windows.
Port 8000 must be free, so stop any `runserver` still running on the host.

## Running (development)

```powershell
docker compose up -d     # database and backend: http://127.0.0.1:8000

cd frontend
npm run dev              # frontend: http://127.0.0.1:5173
```

Open http://127.0.0.1:5173 to see the map.

The Vite dev server forwards every `/api/...` request to Django, so the frontend calls the backend without CORS settings.
Check the connection at http://127.0.0.1:5173/api/health/, which should return `{"status": "ok"}`.

### Useful commands

```powershell
docker compose logs -f backend                          # backend output
docker compose exec backend python manage.py test       # backend tests
docker compose exec db psql -U amsterdam                # SQL prompt
docker compose down                                     # stop; add -v to also delete the database
```

Migrations run each time the backend starts. After changing `requirements.txt`, run `docker compose up -d --build`.
Other database clients, such as QGIS, can connect to `127.0.0.1:5433`, with `amsterdam` as database, user and password (development only).
To use other ports or another password, set `DB_PORT`, `BACKEND_PORT` or `POSTGRES_PASSWORD` in a `.env` file. The password only applies when the database is first created.

## Production build (frontend)

```powershell
cd frontend
npm run build      # output in frontend/dist
npm run preview    # serve the build locally
```

## Map

- Library: MapLibre GL JS
- Base map, switched with the Realistic / Simple toggle (top right):
  - Realistic (default): PDOK aerial photo, current high-resolution (`https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/Actueel_orthoHR/EPSG:3857/{z}/{x}/{y}.jpeg`)
  - Simple: OpenFreeMap "positron" style, light and minimal (`https://tiles.openfreemap.org/styles/positron`)
- Map code: `frontend/src/components/MapView.tsx`, with the base maps in `frontend/src/data/mapStyles.ts`

### Seasons

In the Realistic view, choose Live, Spring, Summer, Autumn or Winter (top right); the choice is remembered.
Live follows the calendar in Amsterdam in whole months: spring starts on 1 March, summer on 1 June, autumn on 1 September and winter on 1 December.

A season changes the leaves (blossom, autumn colours, bare branches) and tints the aerial photo. The colours are in `frontend/src/data/seasons.ts`.
How a tree changes depends on its species, see below.

### Day and night

In the Realistic view, choose Live, Day, Dusk or Night (top right); the choice is remembered.
Live works out how high the sun is above Amsterdam at this moment, and follows it every minute.

- After sunset everything gets darker, street lamps and windows light up, and stars and a moon appear when the map is tilted to the horizon.
- The lamp posts stand where they really are, according to the BGT, day and night; only their light goes on and off. They are all drawn as the classic lantern of the canals (`lampModel.ts`). They come with the streets, so they show in the same area and go off with the Streets button.
- Which windows are lit is made up. In Live, fewer are lit late at night.
- The moon has a fixed place in the south-east, and light and shadows keep their direction all day.
- Colours, brightness and the share of lit windows: `frontend/src/data/daylight.ts`
- The height of the sun: `frontend/src/services/daylight.ts`; drawing: `frontend/src/services/light/`

### Weather

In the Realistic view, choose Live, Sunny, Cloudy, Rain, Snow, Fog or Off (top right); the choice is remembered.
Live shows the weather in Amsterdam now, with the temperature, and asks for it again every 15 minutes. It comes from [Open-Meteo](https://open-meteo.com/) (free for non-commercial use, no key), which the browser contacts directly. Without an answer, the map looks as with Off: a plain clear sky.

- Clouds make the light grey and take away the sun and its shadows, or the stars and the moon. They show when the map is tilted to the horizon.
- Rain makes streets wet, so that they mirror the sky. Snow lies on roofs, trees and the ground, but less on busy roads and not on water. In Live, lying snow follows the measured depth, so it can lie there without falling.
- Fog gets thicker with the distance to the camera, whatever the zoom level, or nothing would be left to see from high up.
- Rain and snow fall on a canvas of their own (`frontend/src/services/precipitation.ts`), so the map itself does not have to be drawn again for them.
- What each button looks like: `frontend/src/data/weather.ts`; how weather changes the light: `withWeather` in `frontend/src/services/daylight.ts`; the live weather: `frontend/src/services/weather.ts`

### Tree species

The scientific name of each tree comes from the register; about 6% have none.
The import gives each species:

- a **kind**, for its colours through the year: evergreen, pink blossom, red in autumn and so on (ten in all)
- a **form**, for its shape, leaves and bark: round, broad, feathery, birch, weeping, column, low, cone or pine

All blossom trees bloom together in spring, although in reality they take turns from February to June.

- Which species has which kind and form: `backend/core/species.py`. After a change, run `import_trees` again.
- How a kind looks in each season: `frontend/src/data/seasons.ts`
- The shape of each form: `frontend/src/data/treeForms.ts`; its leaves and bark are drawn in `frontend/src/services/trees/treePictures.ts`
- Kinds and forms are numbered in the same order in `backend/core/species.py` and in `treeKinds.ts` and `treeForms.ts` in `frontend/src/data/`

A crown is made of loose clumps of small leaves, lit from the south-east, with a soft shadow on the ground.
All forms have the same number of triangles and share one texture and the same two draw calls per group of trees (shadows and trees), so more variety does not make the map slower.

### Streets, parks and water

Every road, pavement, cycle path, lawn and canal, from the BGT, the national large-scale map. Each gets its own surface: asphalt, clinker bricks, paving slabs, red cycle paths, grass, shrubs, water and so on, with kerbs, quays and rails.
They show in the Realistic view from zoom 14.4, up to 900 m from the map centre (450 m on phones), and fade into the aerial photo beyond that. The Streets button turns them on and off, and the choice is remembered.

- The browser loads the tiles straight from PDOK; the backend is not involved.
- Drawing: `frontend/src/services/ground/` (custom WebGL2 layer)
- Colours and textures per surface, and the colours of plants in each season: `frontend/src/data/surfaces.ts`
- Which BGT object gets which surface: `frontend/src/services/ground/classify.ts`
- Distance: `RADIUS` in `groundRenderer.ts`; a lower value makes the map faster
- Waves show on the water from about zoom 17 and keep moving while they are in view. The Waves button opens sliders for their height, length, speed and wind direction (ranges and defaults in `frontend/src/data/waves.ts`), which are remembered too. Everywhere else the water only moves while the map does, so that an idle map costs nothing.
- Private gardens are made up, as the BGT only knows where they are.

### Buildings

Every building with its real roof shape, from [3DBAG](https://3dbag.nl/) (level of detail 2.2, CC BY 4.0).
The roofs are drawn in code: tiles, slates or metal on slopes, gravel or bitumen on flat roofs. The PDOK aerial photo gives each roof face its colour, and large flat roofs also show part of the photo itself.
The walls are made up, as there are no photos of them: brick or plaster with windows and doors, in a style that follows the year of construction. Walls shared with a neighbour stay blank.
They show in the Realistic view from zoom 14; the Buildings button turns them on and off, and the choice is remembered.

- The browser loads the tiles near the map centre straight from `data.3dbag.nl`; the backend is not involved. A tile in the centre is up to 9 MB, so the first visit takes a while on a slow connection. After that they come from the browser's cache.
- Drawing: `frontend/src/services/buildings/` (custom WebGL2 layer)
- Far away, buildings get one colour per wall and roof, and lose chimneys and other small parts: `FAR_BELOW` in `buildingRenderer.ts` sets from where, and a higher value makes the map faster
- Roof materials: `slopedRoof` and `flatRoof` in `frontend/src/services/buildings/buildingShaders.ts`
- Styles of walls (brick colours, windows, doors per period): `frontend/src/data/wallStyles.ts`
- The 3DBAG version is fixed in `tileIndex.ts`; change it there to get newer buildings.
- The map is flat, so each building stands on its own lowest point.

### Trees

About 300,000 trees from Amsterdam's [tree register](https://api.data.amsterdam.nl/v1/docs/datasets/bomen.html), sized by their registered height class.
They show in the Realistic view from zoom 13.5; the Trees button turns them on and off, and the choice is remembered.
They grow out of the ground when they appear and shrink back when turned off, unless the system asks for reduced motion.

- Drawing: `frontend/src/services/trees/` (custom WebGL2 layer)
- Data: the `Tree` table in PostGIS, sent to the browser by `/api/trees/` in a compact binary form (`backend/core/views.py`)
- To refresh the table from the register, run `docker compose exec backend python manage.py import_trees`
