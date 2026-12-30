import struct
import sys
from array import array

from django.db import connection
from django.db.models import Max
from django.http import HttpResponse, JsonResponse
from django.views.decorators.http import condition, require_GET

from .models import Tree

# Same area as maxBounds in frontend/src/components/MapView.tsx: west, south, east, north.
MAP_BOUNDS = (4.72, 52.27, 5.08, 52.44)

# Tree positions as 0..65535 within the map area, sorted by grid cell (64 x 64 cells).
TREES_SQL = """
WITH area AS (
    SELECT ST_Transform(ST_MakeEnvelope(%s, %s, %s, %s, 4326), 3857) AS box
), placed AS (
    SELECT
        round((ST_X(p) - ST_XMin(box)) / (ST_XMax(box) - ST_XMin(box)) * 65535)::int AS x,
        round((ST_YMax(box) - ST_Y(p)) / (ST_YMax(box) - ST_YMin(box)) * 65535)::int AS y,
        round(height * 5)::int AS height,
        kind + 16 * form AS style
    FROM area, core_tree, ST_Transform(location, 3857) AS p
    WHERE location && ST_MakeEnvelope(%s, %s, %s, %s, 4326)
)
SELECT x, y, height, style FROM placed ORDER BY y >> 10, x >> 10, x, y
"""
AREA_SQL = """
SELECT ST_XMin(box), ST_YMin(box), ST_XMax(box), ST_YMax(box)
FROM ST_Transform(ST_MakeEnvelope(%s, %s, %s, %s, 4326), 3857) AS box
"""
MERCATOR_HALF = 20037508.342789244  # EPSG:3857 runs from -this to +this


def health(request):
    return JsonResponse({"status": "ok"})


def trees_etag(request):
    # Every import inserts new rows with higher ids, so the highest id identifies the data.
    # Raise the version when the format or MAP_BOUNDS changes.
    return f'"trees-v3-{Tree.objects.aggregate(last=Max("id"))["last"]}"'


@require_GET
@condition(etag_func=trees_etag)
def trees(request):
    """All trees in the map area in a compact binary form, read by
    frontend/src/services/trees/decodeTrees.ts.

    Little-endian:
        4 x float64   west, north, width, height of the area, in web mercator 0..1
        n x 2 uint16  position inside that area, 0..65535 (steps of about 0.4 m)
        n x uint8     tree height in steps of 0.2 m
        n x uint8     TreeKind + 16 x TreeForm, see species.py
    """
    with connection.cursor() as cursor:
        cursor.execute(AREA_SQL, MAP_BOUNDS)
        west, south, east, north = cursor.fetchone()
        cursor.execute(TREES_SQL, MAP_BOUNDS * 2)
        rows = cursor.fetchall()

    world = 2 * MERCATOR_HALF
    header = struct.pack(
        "<4d",
        (west + MERCATOR_HALF) / world,
        (MERCATOR_HALF - north) / world,
        (east - west) / world,
        (north - south) / world,
    )
    positions = array("H", (value for x, y, _, _ in rows for value in (x, y)))
    if sys.byteorder == "big":
        positions.byteswap()
    heights = bytes(height for _, _, height, _ in rows)
    styles = bytes(style for _, _, _, style in rows)

    response = HttpResponse(
        header + positions.tobytes() + heights + styles, content_type="application/octet-stream"
    )
    # Browsers keep a copy but ask first; unchanged trees cost only a 304 answer.
    response["Cache-Control"] = "no-cache"
    return response
