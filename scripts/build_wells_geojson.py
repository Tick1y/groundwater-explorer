"""
build_wells_geojson.py

Normalizes ADWR Wells 55, ADWR GWSI Sites, and USGS NWIS site data
for the 85087 area into a single wells.geojson.

Well ID strategy:
  - ADWR REGISTRY_ID is the canonical ID when a Wells 55 record exists.
  - GWSI SITE_ID is used as the canonical ID for monitoring-only sites
    that have no corresponding Wells 55 record in the target area.

Spatial filters:
  - Wells 55: ZIP == 85087
  - GWSI / USGS: bounding box approximating ZIP 85087 (see BBOX)

The filter boundary is documented in docs/data-sources.md.
Raw source files are never modified.

Output:
    data/processed/wells.geojson

Usage:
    python scripts/build_wells_geojson.py
"""

import json
from pathlib import Path

import pandas as pd
import geopandas as gpd
from shapely.geometry import Point


# ---------------------------------------------------------------------------
# Paths
# ---------------------------------------------------------------------------

WELLS55_PATH = Path(
    "data/raw/adwr_wells55/Well_Registry_2024_-533628087372080665.geojson"
)
GWSI_SITES_PATH = Path("data/raw/adwr_gwsi/GWSI_Sites.geojson")
USGS_SITES_PATH = Path("data/raw/usgs_nwis/sites.csv")
OUTPUT_PATH = Path("data/processed/wells.geojson")

# ---------------------------------------------------------------------------
# Filters
# ---------------------------------------------------------------------------

TARGET_ZIP = "85087"

# Bounding box used to filter GWSI and USGS sites.
# Approximates ZIP 85087 with a small margin.
# See docs/data-sources.md for the rationale.
BBOX = {
    "lat_min": 33.85,
    "lat_max": 34.05,
    "lon_min": -112.25,
    "lon_max": -112.05,
}


# ---------------------------------------------------------------------------
# Value helpers
# ---------------------------------------------------------------------------

def to_str(val) -> "str | None":
    if pd.isna(val):
        return None
    s = str(val).strip()
    return s or None


def to_float(val) -> "float | None":
    if pd.isna(val):
        return None
    try:
        return float(val)
    except (ValueError, TypeError):
        return None


def to_nonzero_float(val) -> "float | None":
    """Like to_float but returns None for 0.0.

    ADWR uses 0 as a placeholder for missing depth and level values,
    not as a literal measurement of zero feet.
    """
    f = to_float(val)
    return None if (f is None or f == 0.0) else f


def to_int(val) -> "int | None":
    if pd.isna(val):
        return None
    try:
        return int(val)
    except (ValueError, TypeError):
        return None


def to_date(val) -> "str | None":
    """Return ISO YYYY-MM-DD string or None."""
    if pd.isna(val):
        return None
    try:
        return pd.Timestamp(val).strftime("%Y-%m-%d")
    except Exception:
        return None


# ---------------------------------------------------------------------------
# Loaders
# ---------------------------------------------------------------------------

def load_wells55() -> gpd.GeoDataFrame:
    print("Loading ADWR Wells 55...")
    df = gpd.read_file(WELLS55_PATH)
    df = df[df["ZIP"] == TARGET_ZIP].copy()
    print(f"  {len(df):,} records in ZIP {TARGET_ZIP}")
    return df


def load_gwsi() -> gpd.GeoDataFrame:
    print("Loading ADWR GWSI Sites...")
    df = gpd.read_file(GWSI_SITES_PATH)
    df = df[
        (df["DD_LAT"] >= BBOX["lat_min"]) & (df["DD_LAT"] <= BBOX["lat_max"]) &
        (df["DD_LONG"] >= BBOX["lon_min"]) & (df["DD_LONG"] <= BBOX["lon_max"])
    ].copy()
    print(f"  {len(df):,} records in bounding box")
    return df


def load_usgs() -> pd.DataFrame:
    print("Loading USGS NWIS sites...")
    df = pd.read_csv(USGS_SITES_PATH, dtype=str)
    print(f"  {len(df):,} records")
    return df


# ---------------------------------------------------------------------------
# Record builders
# ---------------------------------------------------------------------------

def build_from_w55(w55_row, gwsi_row=None, usgs_row=None) -> dict:
    """Normalize a Wells 55 record, optionally enriched by GWSI and USGS."""
    sources = ["adwr_wells55"]
    if gwsi_row is not None:
        sources.append("adwr_gwsi")
    if usgs_row is not None:
        sources.append("usgs_nwis")

    # Identifiers
    adwr_registry_id = to_str(w55_row["REGISTRY_ID"])
    gwsi_site_id = to_str(gwsi_row["SITE_ID"]) if gwsi_row is not None else None

    # Land surface elevation: prefer GWSI, fall back to USGS
    land_surface_elevation_ft = None
    if gwsi_row is not None:
        land_surface_elevation_ft = to_nonzero_float(gwsi_row["WELL_ALT"])
    if land_surface_elevation_ft is None and usgs_row is not None:
        land_surface_elevation_ft = to_nonzero_float(usgs_row["alt_va"])

    # Well depth: prefer W55, fall back to GWSI
    well_depth_ft = to_nonzero_float(w55_row["WELL_DEPTH"])
    if well_depth_ft is None and gwsi_row is not None:
        well_depth_ft = to_nonzero_float(gwsi_row["WELL_DEPTH"])

    # Water use: prefer W55, fall back to GWSI
    water_use = to_str(w55_row["WATER_USE"])
    if water_use is None and gwsi_row is not None:
        water_use = to_str(gwsi_row["WATER_USE"])

    # Casing diameter: prefer W55, fall back to GWSI
    casing_diameter_in = to_nonzero_float(w55_row["CASING_DIAMETER"])
    if casing_diameter_in is None and gwsi_row is not None:
        casing_diameter_in = to_nonzero_float(gwsi_row["CASE_DIAM"])

    # Measurement summary: from GWSI only
    measurement_count = 0
    latest_dtw_ft = None
    latest_wl_elevation_ft = None
    latest_measurement_date = None
    if gwsi_row is not None:
        measurement_count = to_int(gwsi_row["WL_COUNT"]) or 0
        latest_dtw_ft = to_float(gwsi_row["WL_DTW"])
        latest_wl_elevation_ft = to_float(gwsi_row["WL_ELEV"])
        latest_measurement_date = to_date(gwsi_row["LASTWLDATE"])

    props = {
        # Identifiers
        "well_id":             adwr_registry_id,
        "adwr_registry_id":    adwr_registry_id,
        "gwsi_site_id":        gwsi_site_id,
        "usgs_site_no":        to_str(usgs_row["site_no"]) if usgs_row is not None else None,
        "usgs_station_name":   to_str(usgs_row["station_nm"]) if usgs_row is not None else None,
        # Location
        "coord_accuracy_code":       to_str(usgs_row["coord_acy_cd"]) if usgs_row is not None else None,
        "land_surface_elevation_ft": land_surface_elevation_ft,
        # Well construction
        "well_depth_ft":       well_depth_ft,
        "well_type":           to_str(w55_row["WELLTYPE"]),
        "well_type_group":     to_str(w55_row["WELL_TYPE_GROUP"]),
        "water_use":           water_use,
        "site_use":            to_str(w55_row["SITE_USE"]),
        "casing_depth_ft":     to_nonzero_float(w55_row["CASING_DEPTH"]),
        "casing_diameter_in":  casing_diameter_in,
        "date_installed":      to_date(w55_row["INSTALLED"]),
        "date_drilled":        to_date(gwsi_row["DRILL_DATE"]) if gwsi_row is not None else None,
        # Basin / watershed
        "basin_name":          to_str(w55_row["BASIN_NAME"]),
        "subbasin_name":       to_str(w55_row["SUBBASIN_NAME"]),
        "watershed":           to_str(w55_row["WATERSHED"]),
        "ama":                 to_str(w55_row["AMA"]),
        "county":              to_str(w55_row["COUNTY"]),
        "huc8":                to_str(usgs_row["huc_cd"]) if usgs_row is not None else None,
        # Address (best-effort, for well lookup)
        "address":             to_str(w55_row["ADDRESS1"]),
        "city":                to_str(w55_row["CITY"]),
        "zip":                 to_str(w55_row["ZIP"]),
        # Measurement summary
        "measurement_count":        measurement_count,
        "latest_dtw_ft":            latest_dtw_ft,
        "latest_wl_elevation_ft":   latest_wl_elevation_ft,
        "latest_measurement_date":  latest_measurement_date,
        # Construction-time water level — one-time snapshot, not a monitoring measurement
        "construction_water_level_ft": to_nonzero_float(w55_row["WATER_LEVEL"]),
        # Provenance
        "sources": sources,
    }

    return props, w55_row.geometry


def build_from_gwsi(gwsi_row, usgs_row=None) -> dict:
    """Normalize a GWSI-only record (no matching Wells 55 well in target area)."""
    sources = ["adwr_gwsi"]
    if usgs_row is not None:
        sources.append("usgs_nwis")

    gwsi_site_id = to_str(gwsi_row["SITE_ID"])

    land_surface_elevation_ft = to_nonzero_float(gwsi_row["WELL_ALT"])
    if land_surface_elevation_ft is None and usgs_row is not None:
        land_surface_elevation_ft = to_nonzero_float(usgs_row["alt_va"])

    props = {
        # Identifiers
        "well_id":             gwsi_site_id,
        "adwr_registry_id":    to_str(gwsi_row["REG_ID"]),  # may be non-85087 W55 ID
        "gwsi_site_id":        gwsi_site_id,
        "usgs_site_no":        to_str(usgs_row["site_no"]) if usgs_row is not None else None,
        "usgs_station_name":   to_str(usgs_row["station_nm"]) if usgs_row is not None else None,
        # Location
        "coord_accuracy_code":       to_str(usgs_row["coord_acy_cd"]) if usgs_row is not None else None,
        "land_surface_elevation_ft": land_surface_elevation_ft,
        # Well construction — W55-only fields are null
        "well_depth_ft":       to_nonzero_float(gwsi_row["WELL_DEPTH"]),
        "well_type":           to_str(gwsi_row["WELL_TYPE"]),
        "well_type_group":     None,
        "water_use":           to_str(gwsi_row["WATER_USE"]),
        "site_use":            None,
        "casing_depth_ft":     None,
        "casing_diameter_in":  to_nonzero_float(gwsi_row["CASE_DIAM"]),
        "date_installed":      None,
        "date_drilled":        to_date(gwsi_row["DRILL_DATE"]),
        # Basin / watershed — not in GWSI Sites
        "basin_name":          None,
        "subbasin_name":       None,
        "watershed":           None,
        "ama":                 None,
        "county":              None,
        "huc8":                to_str(usgs_row["huc_cd"]) if usgs_row is not None else None,
        # Address — not in GWSI
        "address":             None,
        "city":                None,
        "zip":                 None,
        # Measurement summary
        "measurement_count":        to_int(gwsi_row["WL_COUNT"]) or 0,
        "latest_dtw_ft":            to_float(gwsi_row["WL_DTW"]),
        "latest_wl_elevation_ft":   to_float(gwsi_row["WL_ELEV"]),
        "latest_measurement_date":  to_date(gwsi_row["LASTWLDATE"]),
        # Not available from GWSI
        "construction_water_level_ft": None,
        # Provenance
        "sources": sources,
    }

    geom = Point(float(gwsi_row["DD_LONG"]), float(gwsi_row["DD_LAT"]))
    return props, geom


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def main():
    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)

    w55 = load_wells55()
    gwsi = load_gwsi()
    usgs = load_usgs()

    # Build GWSI lookup keyed by REG_ID (for W55 join)
    gwsi_by_reg_id = {
        str(row["REG_ID"]): row
        for _, row in gwsi.iterrows()
        if not pd.isna(row["REG_ID"])
    }

    # Build USGS lookup keyed by site_no
    usgs_by_site_no = {
        str(row["site_no"]): row
        for _, row in usgs.iterrows()
    }

    features = []
    skipped = 0
    gwsi_site_ids_used = set()

    # --- Pass 1: all Wells 55 wells in ZIP 85087 ---
    print(f"\nBuilding Wells 55 records...")
    for _, w55_row in w55.iterrows():
        reg_id = str(w55_row["REGISTRY_ID"])
        gwsi_row = gwsi_by_reg_id.get(reg_id)
        usgs_row = None

        if gwsi_row is not None:
            gwsi_site_ids_used.add(str(gwsi_row["SITE_ID"]))
            if gwsi_row["SOURCE"] == "USGS":
                usgs_row = usgs_by_site_no.get(str(gwsi_row["SITE_ID"]))

        props, geom = build_from_w55(w55_row, gwsi_row, usgs_row)

        if geom is None or geom.is_empty:
            skipped += 1
            continue

        features.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [geom.x, geom.y]},
            "properties": props,
        })

    # --- Pass 2: GWSI-only sites not linked to a W55 well in this area ---
    gwsi_only = gwsi[~gwsi["SITE_ID"].astype(str).isin(gwsi_site_ids_used)]
    print(f"Building GWSI-only records ({len(gwsi_only):,} sites)...")
    for _, gwsi_row in gwsi_only.iterrows():
        usgs_row = None
        if gwsi_row["SOURCE"] == "USGS":
            usgs_row = usgs_by_site_no.get(str(gwsi_row["SITE_ID"]))

        props, geom = build_from_gwsi(gwsi_row, usgs_row)
        features.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [geom.x, geom.y]},
            "properties": props,
        })

    # --- Export ---
    geojson = {"type": "FeatureCollection", "features": features}
    OUTPUT_PATH.write_text(json.dumps(geojson, indent=2, default=str))

    # --- Report ---
    print(f"\nExported {len(features):,} wells → {OUTPUT_PATH}")
    if skipped:
        print(f"Skipped {skipped} records with missing geometry")

    source_counts: dict[tuple, int] = {}
    for f in features:
        key = tuple(sorted(f["properties"]["sources"]))
        source_counts[key] = source_counts.get(key, 0) + 1

    print("\nSource breakdown:")
    for sources_key, count in sorted(source_counts.items()):
        print(f"  {' + '.join(sources_key)}: {count:,}")

    with_measurements = sum(
        1 for f in features if f["properties"]["measurement_count"] > 0
    )
    print(f"\nWith measurements:    {with_measurements:,}")
    print(f"Without measurements: {len(features) - with_measurements:,}")


if __name__ == "__main__":
    main()
