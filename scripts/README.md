# Scripts

Python ETL pipeline for downloading, normalizing, and exporting groundwater data.

## Setup

Create and activate a virtual environment from the repo root:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r scripts/requirements.txt
```

Verify the environment:

```bash
python -c "import pandas; import geopandas; print('Environment ready')"
```

## Dependencies

- `pandas` — tabular data wrangling for ADWR and USGS records
- `geopandas` — spatial filtering and GeoJSON export
- `requests` — HTTP downloads from ADWR and USGS
- `shapely` — geometry operations (bounding box, point-in-polygon)
- `pyproj` — coordinate reference system transforms to WGS84

## Scripts

_Scripts will be added as data sources are confirmed and explored._

## Data sources

See `docs/data-sources.md` for dataset descriptions, retrieval dates, and access methods.
