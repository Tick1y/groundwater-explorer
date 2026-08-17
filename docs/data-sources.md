# Data Sources

Documents each external dataset used in the pipeline: where it comes from, how to retrieve it, and when it was last downloaded.

---

## ADWR Wells 55

- **Agency:** Arizona Department of Water Resources
- **Description:** Registered well locations and construction records statewide.
- **Access:** ADWR ArcGIS Hub open data portal — https://gisdata-azwater.opendata.arcgis.com/
- **Format:** GeoJSON, zipped Shapefile, or CSV (portal offers all three)
- **Native CRS:** UTM NAD83 Zone 12 (EPSG:26912) in XML/Shapefile exports; GeoJSON downloads are typically WGS84
- **Spatial filter:** ZIP code 85087 boundary (v0.1); revisit when expanding scope
- **Last retrieved:** _not yet downloaded_
- **Notes:** Well coordinates are self-reported at registration. Location accuracy varies; rural wells may be snapped to section corners.

---

## ADWR Groundwater Site Inventory (GWSI)

- **Agency:** Arizona Department of Water Resources
- **Description:** Groundwater monitoring sites, water-level measurements, and historical hydrographs.
- **Access:** _TBD_
- **Format:** _TBD_
- **Last retrieved:** _not yet downloaded_
- **Notes:** Some GWSI monitoring sites may also appear in USGS NWIS. Cross-reference by USGS site number where available.

---

## USGS National Water Information System (NWIS)

- **Agency:** U.S. Geological Survey
- **Description:** Groundwater monitoring sites and water-level measurements.
- **Access:** USGS NWIS web services — `https://waterservices.usgs.gov/`
- **Format:** JSON or RDB via API
- **Last retrieved:** _not yet downloaded_
- **Notes:** May overlap with ADWR GWSI sites. ADWR well number is canonical; USGS site number stored as cross-reference.
