"""
build_measurements_json.py

Exports individual groundwater level measurements for all wells in
data/processed/wells.geojson into a single measurements.json file.

Source: ADWR GWSI_WW_LEVELS (discrete manual measurements only).
Transducer/automated readings (GWSI_TRANSDUCER_LEVELS) are excluded in v0.1.

Output structure:
    {
        "<well_id>": [
            {
                "date": "YYYY-MM-DD",
                "dtw_ft": <float|null>,
                "wl_elevation_ft": <float|null>,
                "method_code": "<str|null>",
                "method": "<str|null>",
                "remark_code": "<str|null>",
                "remark": "<str|null>",
                "source_agency_code": "<str|null>",
                "source_dataset": "adwr_gwsi"
            },
            ...
        ]
    }

Measurements within each well are sorted by date ascending.

Usage:
    python scripts/build_measurements_json.py
"""

import json
from collections import defaultdict
from pathlib import Path

import pandas as pd


# ---------------------------------------------------------------------------
# Paths
# ---------------------------------------------------------------------------

WELLS_GEOJSON_PATH  = Path("data/processed/wells.geojson")
WW_LEVELS_PATH      = Path(
    "data/raw/adwr_gwsi/GWSI_ZIP_20260714/Data_Tables/GWSI_WW_LEVELS.xlsx"
)
CODE_TABLES_DIR     = Path("data/raw/adwr_gwsi/GWSI_ZIP_20260714/Code_Tables")
OUTPUT_PATH         = Path("data/processed/measurements.json")


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def to_float(val) -> "float | None":
    if pd.isna(val):
        return None
    try:
        return float(val)
    except (ValueError, TypeError):
        return None


def to_date(val) -> "str | None":
    if pd.isna(val):
        return None
    try:
        return pd.Timestamp(val).strftime("%Y-%m-%d")
    except Exception:
        return None


def to_str(val) -> "str | None":
    if pd.isna(val):
        return None
    s = str(val).strip()
    return s or None


def load_code_table(path: Path, code_col: str, desc_col: str) -> dict:
    """Load a GWSI code table into a {code: description} dict."""
    df = pd.read_excel(path)
    result = {}
    for _, row in df.iterrows():
        code = to_str(row[code_col])
        desc = to_str(row[desc_col])
        if code is not None:
            result[code] = desc
    return result


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def main():
    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)

    # --- Load code tables ---
    print("Loading code tables...")
    source_codes = load_code_table(
        CODE_TABLES_DIR / "GWSI_DATA_SOURCES.xlsx",
        code_col="CODE_ENTRY",
        desc_col="CODE_DESCRIPTION",
    )
    method_codes = load_code_table(
        CODE_TABLES_DIR / "GWSI_MM_CODES.xlsx",
        code_col="CODE_ENTRY",
        desc_col="CODE_DESCRIPTION",
    )
    remark_codes = load_code_table(
        CODE_TABLES_DIR / "GWSI_MR_CODES.xlsx",
        code_col="CODE_ENTRY",
        desc_col="CODE_DESCRIPTION",
    )

    # --- Build gwsi_site_id → well_id mapping from wells.geojson ---
    print("Reading wells.geojson...")
    gj = json.loads(WELLS_GEOJSON_PATH.read_text())
    gwsi_to_well_id = {}
    for feature in gj["features"]:
        props = feature["properties"]
        if props["gwsi_site_id"]:
            gwsi_to_well_id[props["gwsi_site_id"]] = props["well_id"]

    print(f"  Wells with GWSI site ID: {len(gwsi_to_well_id):,}")

    # --- Load and filter WW_LEVELS ---
    print("Loading GWSI_WW_LEVELS...")
    ww = pd.read_excel(WW_LEVELS_PATH)
    ww["WLWA_SITE_WELL_SITE_ID"] = ww["WLWA_SITE_WELL_SITE_ID"].astype(str)

    our_site_ids = set(gwsi_to_well_id.keys())
    ww_area = ww[ww["WLWA_SITE_WELL_SITE_ID"].isin(our_site_ids)].copy()
    print(f"  {len(ww_area):,} records across {ww_area['WLWA_SITE_WELL_SITE_ID'].nunique()} sites")

    # --- Normalize and group ---
    print("Normalizing measurements...")
    measurements: dict[str, list] = defaultdict(list)
    skipped = 0

    for _, row in ww_area.iterrows():
        gwsi_site_id = str(row["WLWA_SITE_WELL_SITE_ID"])
        well_id = gwsi_to_well_id.get(gwsi_site_id)
        if well_id is None:
            skipped += 1
            continue

        date = to_date(row["WLWA_MEASUREMENT_DATE"])
        if date is None:
            skipped += 1
            continue

        method_code = to_str(row["WLWA_METHOD_CODE"])
        remark_code = to_str(row["WLWA_REMARK_CODE"])
        source_code = to_str(row["WLWA_SOURCE_CODE"])

        measurements[well_id].append({
            "date":                date,
            "dtw_ft":              to_float(row["WLWA_DEPTH_TO_WATER"]),
            "wl_elevation_ft":     to_float(row["WLWA_WATER_LEVEL_ELEVATION"]),
            "method_code":         method_code,
            "method":              method_codes.get(method_code) if method_code else None,
            "remark_code":         remark_code,
            "remark":              remark_codes.get(remark_code) if remark_code else None,
            "source_agency_code":  source_code,
            "source_agency":       source_codes.get(source_code) if source_code else None,
            "source_dataset":      "adwr_gwsi",
        })

    # Sort each well's measurements by date ascending
    for well_id in measurements:
        measurements[well_id].sort(key=lambda m: m["date"])

    # --- Export ---
    OUTPUT_PATH.write_text(json.dumps(measurements, indent=2))

    # --- Report ---
    total_records = sum(len(v) for v in measurements.values())
    print(f"\nExported {total_records:,} measurements for {len(measurements):,} wells → {OUTPUT_PATH}")
    if skipped:
        print(f"Skipped {skipped} records (missing date or unresolvable site ID)")

    counts = [len(v) for v in measurements.values()]
    print(f"\nMeasurements per well:")
    print(f"  min:    {min(counts)}")
    print(f"  median: {sorted(counts)[len(counts) // 2]}")
    print(f"  max:    {max(counts)}")
    print(f"  mean:   {sum(counts) / len(counts):.1f}")

    # Sample a well with multiple measurements
    sample_id = max(measurements, key=lambda k: len(measurements[k]))
    sample = measurements[sample_id]
    print(f"\nSample — well {sample_id} ({len(sample)} measurements):")
    for m in sample[:3]:
        print(f"  {m}")
    if len(sample) > 3:
        print(f"  ... ({len(sample) - 3} more)")


if __name__ == "__main__":
    main()
