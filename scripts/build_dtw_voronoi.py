"""
build_dtw_voronoi.py

Generates Voronoi / Thiessen polygons for the 124 DTW monitoring wells.
Each polygon represents the area closest to a given monitoring well and
inherits that well's latest depth-to-water (DTW) reading.

No interpolation is performed — each polygon simply gets the value of
its nearest measurement well.  Data gaps show up as large polygons.

Output:
    data/processed/dtw_voronoi.geojson

Usage:
    .venv/bin/python scripts/build_dtw_voronoi.py
"""

import json
from pathlib import Path

import geopandas as gpd
from shapely.geometry import MultiPoint, mapping
from shapely.ops import voronoi_diagram

ROOT = Path(__file__).parent.parent
IN_FILE = ROOT / "data" / "processed" / "wells.geojson"
OUT_FILE = ROOT / "data" / "processed" / "dtw_voronoi.geojson"

# Bounding box of the study area with a generous buffer so that edge
# voronoi cells are clipped to something reasonable rather than extending
# to infinity.  These bounds include all 124 DTW wells plus ~10 km margin.
STUDY_BBOX_BUFFER_DEG = 0.08  # ~8 km at this latitude


def main() -> None:
    gdf = gpd.read_file(IN_FILE)

    # Keep only wells that have a valid DTW reading.
    dtw = gdf[
        (gdf["measurement_count"].fillna(0) > 0)
        & (gdf["latest_dtw_ft"].notna())
        & (gdf["latest_dtw_ft"] > 0)
    ].copy()
    print(f"DTW monitoring wells: {len(dtw)}")

    # Build the clipping envelope from the well extents + buffer.
    minx, miny, maxx, maxy = dtw.total_bounds
    minx -= STUDY_BBOX_BUFFER_DEG
    miny -= STUDY_BBOX_BUFFER_DEG
    maxx += STUDY_BBOX_BUFFER_DEG
    maxy += STUDY_BBOX_BUFFER_DEG

    from shapely.geometry import box as shapely_box
    envelope = shapely_box(minx, miny, maxx, maxy)

    # Compute Voronoi diagram.  shapely's voronoi_diagram returns a
    # GeometryCollection of polygons; we need to match each polygon back
    # to its source well.
    points = MultiPoint(list(dtw.geometry))
    regions = voronoi_diagram(points, envelope=envelope)

    # For each Voronoi region, find the DTW well whose point falls inside it.
    records = []
    for region in regions.geoms:
        clipped = region.intersection(envelope)
        if clipped.is_empty:
            continue
        # Find which monitoring well is inside this region.
        matched = dtw[dtw.geometry.within(region)]
        if matched.empty:
            # Fallback: nearest point (handles floating-point edge cases).
            idx = dtw.geometry.distance(region.centroid).idxmin()
            matched = dtw.loc[[idx]]
        row = matched.iloc[0]
        records.append({
            "type": "Feature",
            "geometry": mapping(clipped),
            "properties": {
                "well_id": row["well_id"],
                "latest_dtw_ft": float(row["latest_dtw_ft"]),
                "latest_measurement_date": str(row["latest_measurement_date"])
                if row["latest_measurement_date"] is not None
                else None,
                "measurement_count": int(row["measurement_count"]),
            },
        })

    geojson = {"type": "FeatureCollection", "features": records}
    OUT_FILE.write_text(json.dumps(geojson, separators=(",", ":")))
    print(f"Written {len(records)} polygons → {OUT_FILE}")

    dtw_vals = [r["properties"]["latest_dtw_ft"] for r in records]
    print(f"DTW range in output: {min(dtw_vals):.0f} – {max(dtw_vals):.0f} ft")


if __name__ == "__main__":
    main()
