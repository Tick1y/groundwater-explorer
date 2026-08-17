# Normalized Data Schema

Defines the normalized fields for `wells.geojson` and `measurements.json`.
All fields are derived from actual source data inspected during exploration.
Fields that do not exist in any source dataset are not included.

See `data-sources.md` for source dataset descriptions and retrieval dates.

---

## wells.geojson

Each feature is a GeoJSON Point in WGS84 (EPSG:4326).
One record per physical or registered well.

### Identifiers

| Field | Type | Source | Notes |
|---|---|---|---|
| `well_id` | string | derived | Canonical ID. ADWR `REGISTRY_ID` if present; `GWSI_SITE_ID` for monitoring-only sites with no Wells 55 record |
| `adwr_registry_id` | string\|null | Wells 55 `REGISTRY_ID`, GWSI `REG_ID` | ADWR well number; what owners see on well completion reports |
| `gwsi_site_id` | string\|null | GWSI `SITE_ID` | ADWR GWSI monitoring site identifier |
| `usgs_site_no` | string\|null | USGS `site_no` | USGS NWIS site number; null if no USGS record |
| `usgs_station_name` | string\|null | USGS `station_nm` | Human-readable USGS station name |

### Location

Coordinates are stored in GeoJSON geometry (Point). These fields carry supplementary location metadata.

| Field | Type | Source | Notes |
|---|---|---|---|
| `coord_accuracy_code` | string\|null | USGS `coord_acy_cd` | USGS coordinate accuracy code (e.g. F=1/10 sec ~±3m, S=1 sec ~±30m). Only available for USGS records. |
| `land_surface_elevation_ft` | float\|null | GWSI `WELL_ALT`, USGS `alt_va` | Elevation of land surface at well in feet. Prefer GWSI value; fall back to USGS. USGS values use NGVD29 datum. |

### Well Construction

| Field | Type | Source | Notes |
|---|---|---|---|
| `well_depth_ft` | float\|null | Wells 55 `WELL_DEPTH`, GWSI `WELL_DEPTH` | Total drilled depth in feet. Prefer Wells 55; fall back to GWSI. |
| `well_type` | string\|null | Wells 55 `WELLTYPE`, GWSI `WELL_TYPE` | Detailed type (e.g. EXEMPT, EXEMPT - DOMESTIC STOCK, ENV - MONITOR OR PIEZOMETER) |
| `well_type_group` | string\|null | Wells 55 `WELL_TYPE_GROUP` | Broad group: EXEMPT, NON-EXEMPT, MONITOR, OTHER. Only available from Wells 55. |
| `water_use` | string\|null | Wells 55 `WATER_USE`, GWSI `WATER_USE` | Declared water use (e.g. DOMESTIC WATER PRODUCTION, PUBLIC SUPPLY) |
| `site_use` | string\|null | Wells 55 `SITE_USE` | Site use classification. Only available from Wells 55. |
| `casing_depth_ft` | float\|null | Wells 55 `CASING_DEPTH` | Depth of well casing in feet. Only available from Wells 55. |
| `casing_diameter_in` | float\|null | Wells 55 `CASING_DIAMETER`, GWSI `CASE_DIAM` | Casing diameter in inches. |
| `date_installed` | string\|null | Wells 55 `INSTALLED` | Date well was installed. Raw string from source ("Thu, 01 Jan 1981 00:00:00 GMT" format); parse to ISO date during normalization. |
| `date_drilled` | string\|null | GWSI `DRILL_DATE` | Date well was drilled. ISO date string after normalization. |

### Basin and Watershed

| Field | Type | Source | Notes |
|---|---|---|---|
| `basin_name` | string\|null | Wells 55 `BASIN_NAME` | ADWR groundwater basin name. 100% populated in Wells 55. |
| `subbasin_name` | string\|null | Wells 55 `SUBBASIN_NAME` | ADWR groundwater sub-basin name. 100% populated in Wells 55. |
| `watershed` | string\|null | Wells 55 `WATERSHED` | Watershed name. 100% populated in Wells 55. |
| `ama` | string\|null | Wells 55 `AMA` | ADWR Active Management Area designation. "NOT WITHIN ANY AMA OR INA" where applicable. |
| `county` | string\|null | Wells 55 `COUNTY` | Arizona county name. |
| `huc8` | string\|null | USGS `huc_cd` | USGS HUC8 watershed code. Only available for USGS records. |

### Address

Best-effort fields for the well lookup use case. Well coordinates are registered at permit time and may not match a street address precisely.

| Field | Type | Source | Notes |
|---|---|---|---|
| `address` | string\|null | Wells 55 `ADDRESS1` | Street address as recorded at well registration. 98% populated in Wells 55. |
| `city` | string\|null | Wells 55 `CITY` | City as recorded at registration. |
| `zip` | string\|null | Wells 55 `ZIP` | ZIP code as recorded at registration. |

### Measurement Summary

Summary fields for map display. These allow the map to show measurement status per well without loading `measurements.json`. Do not use `construction_water_level_ft` as a current groundwater level — it is a one-time reading recorded at well completion.

| Field | Type | Source | Notes |
|---|---|---|---|
| `measurement_count` | int | GWSI `WL_COUNT` | Number of discrete water level measurements on record. 0 if no GWSI record. |
| `latest_dtw_ft` | float\|null | GWSI `WL_DTW` | Most recent measured depth to water in feet below land surface. Null if no measurements. |
| `latest_wl_elevation_ft` | float\|null | GWSI `WL_ELEV` | Most recent water surface elevation in feet. Derived from land surface elevation minus DTW. Null if no measurements or no elevation. |
| `latest_measurement_date` | string\|null | GWSI `LASTWLDATE` | ISO date of the most recent water level measurement. |
| `construction_water_level_ft` | float\|null | Wells 55 `WATER_LEVEL` | Depth to water recorded at well completion. One-time value, not a monitoring measurement. Null or zero where not recorded. |

### Source Provenance

| Field | Type | Notes |
|---|---|---|
| `sources` | array of strings | Datasets that contributed to this record. Values: `"adwr_wells55"`, `"adwr_gwsi"`, `"usgs_nwis"`. A well appearing in all three would have all three values. |

---

## measurements.json

Structure: a JSON object keyed by `well_id`. Each value is an array of individual water level measurement records, ordered by date ascending.

```json
{
  "55-084969": [
    {
      "date": "1981-03-12",
      "dtw_ft": 153.0,
      "source_agency": "adwr",
      "source_dataset": "adwr_gwsi"
    }
  ]
}
```

### Measurement record fields

Confirmed against both ADWR GWSI `GWSI_WW_LEVELS.xlsx` (308,610 statewide discrete records) and USGS OGC API `/field-measurements` endpoint (parameter code 72019).

| Field | Type | Source | Notes |
|---|---|---|---|
| `date` | string | GWSI `WLWA_MEASUREMENT_DATE`, USGS `time` | ISO 8601 date (YYYY-MM-DD) |
| `dtw_ft` | float\|null | GWSI `WLWA_DEPTH_TO_WATER`, USGS `value` | Depth to water in feet below land surface. 94% populated in GWSI. |
| `wl_elevation_ft` | float\|null | GWSI `WLWA_WATER_LEVEL_ELEVATION`, USGS derived | Water surface elevation in feet. 94% populated in GWSI. |
| `method_code` | string\|null | GWSI `WLWA_METHOD_CODE`, USGS `observing_procedure_code` | Method code; decode via GWSI code tables or USGS procedure name |
| `method` | string\|null | USGS `observing_procedure` | Plain-text method (e.g. "GW level, calib electric tape"). GWSI provides code only; decode from `Code_Tables` if needed. |
| `remark_code` | string\|null | GWSI `WLWA_REMARK_CODE`, USGS `qualifier` | Quality remark or condition flag. 9% populated in GWSI; decode from code tables. |
| `source_agency_code` | string\|null | GWSI `WLWA_SOURCE_CODE`, USGS `measuring_agency` | Source agency code (e.g. "U" for USGS, "AZ014" for ADWR) |
| `source_dataset` | string | derived | `"adwr_gwsi"` or `"usgs_nwis"` |

**Not included for v0.1:** `GWSI_TRANSDUCER_LEVELS` (continuous automated readings) are excluded. Mixing automated high-frequency readings with discrete manual measurements without clear flagging would be misleading. Transducer data can be added in a later version with appropriate labeling.

---

## Field exclusions

Fields from source datasets intentionally not carried into the normalized schema:

| Excluded field(s) | Reason |
|---|---|
| `OBJECTID` (all sources) | Internal ArcGIS row ID, no meaning outside the source system |
| `PROGRAM` | Always "55" in Wells 55 data |
| `RGR_PUMP_DATA` | Administrative flag, not relevant to groundwater levels |
| `DLIC_NUM` | Driller license number, administrative |
| `APPROVED` | 43% populated, unclear semantics |
| `CASING_TYPE` | Not needed for v0.1 display |
| `PUMP_TYPE`, `PUMP_POWER`, `PUMPRATE`, `TESTEDRATE`, `DRAW_DOWN` | Pump test data, not relevant to groundwater level analysis |
| `COMPLETION_REPORT_STATUS`, `DRILL_LOG`, `WELL_CANCELLED` | Administrative flags, sparsely populated |
| `CADASTRAL`, `WHOLE_TOWNSHIP`, `HALF_TOWNSHIP`, `NORTHSOUTH`, `WHOLE_RANGE`, `HALF_RANGE`, `EASTWEST`, `SECTION`, `QUARTER_*`, `QUAD_CODE` | PLSS legal description; redundant with coordinates |
| `UTM_X_METERS`, `UTM_Y_METERS` | Redundant with WGS84 GeoJSON geometry |
| `LAT_NAD27`, `LONG_NAD27` | Old datum; redundant with WGS84 |
| `ADDRESS2`, `STATE`, `ZIP4` | Too sparse or constant to be useful |
| `IDXBK`, `QUASI_IDX_WELL`, `GOES_ENABLED`, `TRANSDUCER_ACTIVE`, `FREQUENCY` | Sparse (≤5%) or monitoring instrument admin fields |
| `DRILL_DATE_TEXT`, `LSTWLDT_TEXT` | Duplicate of `DRILL_DATE`, `LASTWLDATE` (already datetime) |
| `REG_ID_LINK` | HTML markup, not data |
| `agency_cd` | Tracked implicitly in `sources` array |
| `site_tp_cd` | Always GW in this dataset |
| `dec_coord_datum_cd` | Always NAD83 in this dataset |
| `alt_datum_cd` | USGS alt uses NGVD29; documented in data-sources.md, not per-record |
