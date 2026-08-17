"""
inspect_adwr_wells.py

Reads an ADWR well registry dataset and prints its columns, record count,
coordinate reference system, and a sample of records.

Supports: zipped shapefile (.zip), shapefile (.shp), GeoJSON (.geojson/.json), CSV (.csv)

Usage:
    python scripts/inspect_adwr_wells.py <path-to-dataset>

Example:
    python scripts/inspect_adwr_wells.py data/raw/adwr_wells55/wells.geojson
    python scripts/inspect_adwr_wells.py data/raw/adwr_wells55/wells.zip

The source file is never modified.
"""

import sys
import zipfile
import tempfile
from pathlib import Path

import pandas as pd
import geopandas as gpd


SAMPLE_ROWS = 5


def load_dataset(path: Path):
    """Load the dataset and return (dataframe, is_spatial)."""
    suffix = path.suffix.lower()

    if suffix == ".zip":
        # Zipped shapefile — extract to a temp dir and read
        with tempfile.TemporaryDirectory() as tmp:
            with zipfile.ZipFile(path) as zf:
                zf.extractall(tmp)
            shp_files = list(Path(tmp).rglob("*.shp"))
            if not shp_files:
                raise ValueError(f"No .shp file found inside {path}")
            return gpd.read_file(shp_files[0]), True

    if suffix == ".shp":
        return gpd.read_file(path), True

    if suffix in (".geojson", ".json"):
        return gpd.read_file(path), True

    if suffix == ".csv":
        return pd.read_csv(path), False

    raise ValueError(
        f"Unsupported file format: {suffix}\n"
        "Supported: .zip (shapefile), .shp, .geojson, .json, .csv"
    )


def inspect(path: Path) -> None:
    print(f"\nDataset: {path}")
    print(f"File size: {path.stat().st_size / 1024:.1f} KB\n")

    df, is_spatial = load_dataset(path)

    # Record count
    print(f"Record count: {len(df):,}")

    # Coordinate reference system
    if is_spatial:
        crs = df.crs
        if crs:
            print(f"CRS: {crs.name} (EPSG:{crs.to_epsg()})")
        else:
            print("CRS: not defined")
    else:
        print("CRS: n/a (CSV — no spatial metadata)")

    # Columns
    cols = [c for c in df.columns if c != "geometry"]
    print(f"\nColumns ({len(cols)}):")
    for col in cols:
        dtype = df[col].dtype
        non_null = df[col].notna().sum()
        pct = non_null / len(df) * 100 if len(df) else 0
        print(f"  {col:<40} {str(dtype):<12} {non_null:>6,} non-null ({pct:.0f}%)")

    # Sample records — drop geometry column for readable output
    print(f"\nSample ({SAMPLE_ROWS} records):")
    sample = df.drop(columns=["geometry"], errors="ignore").head(SAMPLE_ROWS)
    pd.set_option("display.max_columns", None)
    pd.set_option("display.width", 120)
    pd.set_option("display.max_colwidth", 30)
    print(sample.to_string(index=False))
    print()


def main():
    if len(sys.argv) != 2:
        print(__doc__)
        sys.exit(1)

    path = Path(sys.argv[1])
    if not path.exists():
        print(f"Error: file not found: {path}")
        sys.exit(1)

    inspect(path)


if __name__ == "__main__":
    main()
