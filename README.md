# Digital Twin Amsterdam

A live 3D map of Amsterdam, inspired by [ovnl.app](https://ovnl.app/).
Currently: a Django backend with a health endpoint and a React frontend showing a 3D MapLibre map of Amsterdam.

See [FEATURES.md](FEATURES.md) for the full feature reference.

## Project structure

```
backend/    Django 5.2 project (config/ = settings and URLs, core/ = first app)
frontend/   React + TypeScript + Vite + Tailwind CSS app with MapLibre GL JS
```

## Requirements

- Python 3.12+ (tested with 3.13)
- Node.js 20+ (tested with 24)

## First-time setup

### Backend

```powershell
cd backend
python -m venv .venv
Set-ExecutionPolicy -Scope Process -ExecutionPolicy RemoteSigned
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python manage.py migrate
```

### Frontend

```powershell
cd frontend
npm install
```

## Running (development)

Use two terminals.

**Terminal 1: backend** (http://127.0.0.1:8000)

```powershell
cd backend
Set-ExecutionPolicy -Scope Process -ExecutionPolicy RemoteSigned
.\.venv\Scripts\Activate.ps1
python manage.py runserver
```

**Terminal 2: frontend** (http://127.0.0.1:5173)

```powershell
cd frontend
npm run dev
```

Open http://127.0.0.1:5173 to see the map.

The Vite dev server forwards every `/api/...` request to Django, so the frontend calls the backend without CORS settings.
Check the connection at http://127.0.0.1:5173/api/health/, which should return `{"status": "ok"}`.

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
- Map code: `frontend/src/MapView.tsx`
