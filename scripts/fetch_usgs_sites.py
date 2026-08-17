"""
fetch_usgs_sites.py

Fetches USGS NWIS groundwater monitoring sites for the 85087 area,
saves the raw response unchanged, and prints an inspection summary.

The bounding box is a rough approximation of the 85087 ZIP + surroundings.
Adjust BBOX if the spatial filter needs to change.

Usage:
    python scripts/fetch_usgs_sites.py

Output:
    data/raw/usgs_nwis/sites_raw.rdb   — raw response from USGS (never modified)
    data/raw/usgs_nwis/sites.csv       — parsed tabular version for inspection
"""

import sys
import requests
import pandas as pd
from pathlib import Path

# Bounding box: west, south, east, north
# Approximate coverage of ZIP 85087 with a small buffer
BBOX = {
    "west":  -112.25,
    "south":  33.85,
    "east":  -112.05,
    "north":  34.05,
}

NWIS_SITE_URL = "https://waterservices.usgs.gov/nwis/site/"

RAW_DIR = Path("data/raw/usgs_nwis")
RAW_RDB  = RAW_DIR / "sites_raw.rdb"
RAW_CSV  = RAW_DIR / "sites.csv"

SAMPLE_ROWS = 5


def fetch_sites() -> str:
    params = {
        "format":      "rdb",
        "bBox":        f"{BBOX['west']},{BBOX['south']},{BBOX['east']},{BBOX['north']}",
        "siteType":    "GW",       # groundwater only
        "siteStatus":  "all",
        "hasDataTypeCd": "gw",     # only sites with groundwater data
    }

    print(f"Fetching USGS NWIS groundwater sites...")
    print(f"Bounding box: {BBOX}")
    resp = requests.get(NWIS_SITE_URL, params=params, timeout=30)
    resp.raise_for_status()
    return resp.text


def parse_rdb(rdb_text: str) -> pd.DataFrame:
    """Parse USGS RDB (tab-delimited) format, skipping comment lines."""
    lines = rdb_text.splitlines()
    data_lines = [l for l in lines if not l.startswith("#")]
    if len(data_lines) < 2:
        raise ValueError("No data returned from USGS NWIS — check bounding box or parameters.")
    # First non-comment line is headers, second is field-width descriptors (skip it)
    headers = data_lines[0].split("\t")
    rows = [l.split("\t") for l in data_lines[2:] if l.strip()]
    return pd.DataFrame(rows, columns=headers)


def inspect(df: pd.DataFrame) -> None:
    print(f"\nRecord count: {len(df):,}")
    print(f"\nColumns ({len(df.columns)}):")
    for col in df.columns:
        non_null = df[col].notna().sum()
        non_empty = (df[col].str.strip() != "").sum() if df[col].dtype == object else non_null
        pct = non_empty / len(df) * 100 if len(df) else 0
        print(f"  {col:<40} {non_empty:>5,} non-empty ({pct:.0f}%)")

    print(f"\nSample ({SAMPLE_ROWS} records):")
    pd.set_option("display.max_columns", None)
    pd.set_option("display.width", 120)
    pd.set_option("display.max_colwidth", 30)
    print(df.head(SAMPLE_ROWS).to_string(index=False))
    print()


def main():
    RAW_DIR.mkdir(parents=True, exist_ok=True)

    rdb_text = fetch_sites()

    # Preserve raw response unchanged
    RAW_RDB.write_text(rdb_text, encoding="utf-8")
    print(f"Raw response saved to {RAW_RDB}")

    df = parse_rdb(rdb_text)

    # Save parsed CSV for easier future reference
    df.to_csv(RAW_CSV, index=False)
    print(f"Parsed CSV saved to {RAW_CSV}")

    inspect(df)


if __name__ == "__main__":
    main()
