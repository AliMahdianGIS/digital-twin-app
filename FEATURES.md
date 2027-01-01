# Digital Twin Amsterdam: Feature Reference

Reference project: [ovnl.app](https://ovnl.app/), a live 3D map of Dutch public transport.
Analysed 2026-12-27 from its public page and JavaScript bundles.

---

## 1. Technology (confirmed from the code)

| Part | What ovnl.app uses |
|---|---|
| Map library | **MapLibre GL JS 5.24.2** |
| 3D rendering | MapLibre `fill-extrusion` + hand-written **WebGL2** custom layers (`type: "custom"`), with no Three.js or deck.gl |
| Base map | OpenFreeMap vector tiles (OpenMapTiles schema, Noto Sans fonts) |
| Buildings | 3DBAG (converted) |
| Aerial photo / streets | PDOK aerial imagery, BGT via PDOK |
| Front end | Plain JavaScript, no framework; ES-module bundles (probably esbuild) |
| Journey planner | Separate module loaded only when needed (URL in a `<meta name="ovnl-plan">` tag) |
| Storage | Settings and last map position in `localStorage` |
| Analytics | Cloudflare (no cookies); Google Analytics only after consent |

---

## 2. Live data layers

| Layer | Source | How it works |
|---|---|---|
| Buses, trams, metros | OVapi | GPS about once a minute, smoothed between updates |
| Trains | OVapi times + track geometry | Position estimated from departure/arrival times along the track (no public GPS) |
| Ferries | Predicted times / timetable | No GPS |
| Aircraft | adsb.fi, adsb.lol; routes from adsbdb | Updated every 10 s |
| Ships | EuRIS (AIS ship tracking) | Rivers, canals, ports; one generic 3D model |
| Shared bikes and scooters | openOV (OV-fiets), Donkey Republic, Check, Felyx | Shows availability only, no booking |
| Motorway traffic | NDW road sensors (per minute) | Simulated cars, real road signs, "km of jams" count (stretches under 50 km/h) |
| Bridges and roadworks | NDW, Rijkswaterstaat | Open / planned-opening status |
| Weather | KNMI rain radar, Open-Meteo | Radar from the last 30 min; clouds, wind, temperature |
| Stops | DOVA Centraal Haltebestand | Click a stop for live departures |

---

## 3. 3D city and scenery

- 3D buildings (3DBAG), aerial photo ground, BGT streets (the last done here too: `frontend/src/services/ground/`)
- Track heights (ProRail), roundabouts (NWB), windmills and landmarks (Kadaster TOP10NL)
- Trees (BGT street trees + ANK/RIVM woodland; details in section 8), zebra crossings and give-way signs (OSM)
- Parked cars traced from aerial photos (not live)
- Decorative street lamps and lit windows
- 3D bridge decks and spans (custom WebGL layers)

---

## 4. Interaction

- **Ride along**: click a vehicle and the camera follows it; drag to look around; "Move" lets go
- Vehicle panel with details and the data source used
- Click a stop or station: live departures
- Route line and ring for the selected vehicle
- Search (`/` key)
- Camera presets: From above, Tilted, Low, Circle around, Route
- TV view (automatic touring), hide-interface mode
- Move/Turn mode switch
- Quick-start buttons: Ride a train, Follow a plane, See motorway traffic, See Amsterdam
- Top menu: Plan a journey, Ride along, Disruptions
- Live counter of vehicles on the map

### Controls
- **Mouse**: drag = move, right-drag = turn, scroll = zoom
- **Touch**: one finger = move, twist = turn, pinch = zoom, two-finger slide = tilt
- **Keyboard**: WASD/arrows move, Q/E turn, R/F tilt, +/− zoom, N north, T tilt toggle, O circle, L route line, H hide UI, `/` search, Esc close

---

## 5. Settings panel

- View: Realistic / Simple
- Time of day: Real time / Day / Dusk / Night (also `?light=night` in the URL)
- Season: Live / Spring / Summer / Autumn / Winter
- Weather: Live / Sunny / Cloudy / Rain / Snow / Fog / Off
- Appearance: Dark / Light
- Language: ovnl.app offers Dutch / English; **this project is English only**
- On/off switches: trees, shared bikes and scooters, bridges and roadworks, visitor statistics, interface
- Colour vehicles by: type or delay (with legend)

---

## 6. Night lighting

Everything is driven by **how high the sun is**:

1. **Sun position** is calculated from the time and the map's location (an astronomy formula). Day = 35°, Dusk = −1.5°, Night = −25° when overridden by the menu.
2. The sun height becomes one number `w` from 0 (night) to 2 (day):
   `w = alt < -1 ? clamp((alt + 9) / 8) : 1 + clamp((alt + 1) / 9)`
3. **Map colours** are blended from night, dusk and day versions using `setPaintProperty`; `map.setLight()` and `map.setSky()` get the sun's colour and direction.
4. **Sky shader**: moon disc with a halo, twinkling stars, moonlight reflected on water, fog with a warm city-glow tint at night.
5. **Street lamps** are generated along OSM street lines, set back from the centre by road type (minor 3.6 m … primary 7.5 m), and thinned out to at least 25 m apart. Each lamp is drawn as an orange ground glow (`#ffa84e`) plus a bright bulb about 6 m up that always faces the camera, using **additive blending**.
6. **Lit windows** are generated on building faces and stored per map cell. The share that is lit follows the hour in Amsterdam, capped at about 60,000 windows, and only a few cells are generated per frame.
7. **Vehicle lights**: headlight beams that grow with speed and fade in as it gets dark; red tail lights that get stronger under braking.
8. **Bloom** (glow around bright lights): pick out the brightest pixels → shrink the image in 2–4 steps → enlarge and add them together. The brightness cutoff is lower at night.

---

## 7. Build plan for Amsterdam

1. **Foundation**: MapLibre GL 5 + OpenFreeMap + 3DBAG buildings + PDOK aerial photo, limited to Amsterdam
2. **Live public transport**: backend that polls OVapi and sends positions to the browser; smoothed movement; stop departures
3. **Camera**: ride-along, presets, keyboard and touch controls
4. **Layers**: aircraft, ships, shared bikes, NDW traffic, bridges, weather
5. **Atmosphere**: sun position, colour blending, street lamps, lit windows, seasons, trees
6. **Custom WebGL**: instanced vehicles, glowing dots with additive blending, sky shader, bloom
7. **Polish**: settings panel, English only, dark/light theme, saved settings, touch support

---

## 8. Trees

### How ovnl.app does it (from its `extra-*.js` bundle)

**Data (three sources):**
1. **Street trees from BGT.** PDOK's BGT vector tiles (`https://api.pdok.nl/lv/bgt/ogc/v1/tiles/WebMercatorQuad/{z}/{y}/{x}?f=mvt`), layer `vegetatieobject` with `plus_type === "boom"`: one point per registered tree. Street lamps come from the same tiles (`paal` / `lichtmast`).
2. **A prepared binary file of trees with heights** for areas processed ahead of time. A missing height is made up as `7 + 6 × random`, so 7–13 m.
3. **Woodland from ANK/RIVM.** `/woods/index.json` plus coverage tiles say where there is tree cover; fake trees are scattered there in the browser, with masks so none land on roads or buildings. This fills parks and woods.

**Drawing (one custom WebGL layer, no Three.js):**
- **Crown model:** a small low-poly tree built in code: 34 leaf cards placed around a sphere plus a 4-sided trunk. The leaf texture is drawn on a 128×128 canvas at runtime, so no image files.
- **Instancing:** all trees drawn with `drawArraysInstanced`, one call per group, with position, height and a random value per tree.
- **Two levels of detail:** near trees use the full model; far trees are flat squares facing the camera, using pictures of the tree rendered from several angles at startup.
- **Limits:** visible from zoom 13.4, at most 40,000 trees at once (fewer on phones), out to about 2.8 km for street trees and 6.5 km for woodland.
- **Smaller touches:** trees fade in over 700 ms; a `season` value changes the leaf colour; trees on bridge decks are hidden.
- **Settings:** Trees On/Off switch saved in `localStorage` (`ovnl.trees`); trees appear only in the realistic view.

### Plan for this project

**1. Data**
- Use **Amsterdam's own tree register** (Gemeente Amsterdam "Bomen", `api.data.amsterdam.nl`): it has real height classes, which BGT lacks. Convert it once into a compact file in `frontend/public/` (or serve it from Django) with position, height and a random value per tree.
- **BGT `vegetatieobject` tiles** as fallback or extra source where the register has gaps (PDOK, no key).
- Leave ANK woodland scattering until later: Amsterdam is mostly street and park trees, and this is the most complicated part.

**2. Drawing**
- Go straight to a **custom WebGL2 layer with instancing** (as ovnl.app does, and as planned in step 6 of section 7), not `fill-extrusion`, which would be thrown away.
- Start with the near model only: low-poly crown of leaf cards plus a trunk, sized by tree height. Add the far-away pictures later when performance needs them.
- Same limits: zoom ≥ 13.5, about 40k trees maximum, load only trees for the part of the map in view.

**3. Fitting into the app**
- `setStyle()` removes custom layers, so add the tree layer again on `style.load`.
- Show trees only in Realistic mode; add a Trees On/Off switch next to the mode toggle.
- Colour leaves by season, tied to the Season setting.

**Status:** steps 1-3 below are done, plus a simpler tree model for far trees (`backend/core/management/commands/import_trees.py`, `frontend/src/services/trees/`). The trees are stored in PostGIS and served by `/api/trees/`, not kept as a file in the frontend. Seasons are done too (`frontend/src/data/seasons.ts`): Live or a chosen season, with bare trees in winter. Species come from the register and decide the shape, leaves, bark (nine forms), blossom, autumn colour and whether a tree stays green (`backend/core/species.py`). Still open: BGT gap filling, woodland.

**Order:** (1) data script, (2) instanced tree layer that survives style switches, (3) On/Off switch, (4) far-away versions and season tint, (5) optional woodland.
