# 85087 Groundwater Explorer

## Purpose

Build a public hobby application that aggregates publicly available groundwater and well information around ZIP code 85087 and presents it on an interactive map.

The project's initial objective is to describe observed groundwater conditions, not to claim a definitive estimate of groundwater availability or aquifer capacity.

## Primary questions

The application should help answer:

How deep are registered wells in this area?

How deep below land surface has groundwater been observed?

Where are groundwater measurements sparse?

How have measured groundwater levels changed over time?

How do observations differ geographically and across groundwater basin or sub-basin boundaries?

## Geographic scope

The initial user-facing viewport will cover ZIP code 85087 and a surrounding buffer.

ZIP boundaries are only a discovery and presentation boundary. Hydrologic analysis will use ADWR groundwater basins, sub-basins and watersheds where available.

## Initial data sources

ADWR Wells 55 will provide registered-well locations and construction information.

ADWR Groundwater Site Inventory will provide groundwater monitoring locations, measurements and historical hydrographs.

USGS Water Data will provide additional monitoring locations and groundwater measurements.

Maricopa County GIS and Assessor datasets may later provide parcel boundaries and parcel identifiers.

Real-estate listing information will be considered optional enrichment and will not be treated as authoritative groundwater information.

## Core data model

A Well represents a physical or registered groundwater well and contains a source identifier, location, well depth, completion information, well type, basin/sub-basin identifiers and source metadata.

A Measurement belongs to a Well and contains measurement date, depth to water, measurement method, source and applicable quality flags.

A Source records provenance including agency, dataset, retrieval date and original record identifier.

Raw source data will be preserved separately from normalized application data.

## Derived measurements

The application may calculate latest depth to water, earliest depth to water, change between comparable observations, long-term groundwater-level trend and water-surface elevation when appropriate elevation data are available.

Every derived value must retain a relationship to its source observations.

## Map

The initial map will display individual wells as points.

Users should be able to select a well and view well depth, latest measured groundwater depth, date of measurement, data source and historical observations.

Later versions may add groundwater-level contours or interpolated surfaces. Interpolation must display data density or uncertainty and must not interpolate indiscriminately across incompatible groundwater basins or geologic units.

## Architecture

A Python ETL pipeline will download, normalize, validate and export the source datasets.

Version 1 will export a GeoJSON dataset used directly by a Next.js/MapLibre web application.

Version 2 may move normalized observations into PostgreSQL/PostGIS when dataset size or query requirements justify a database.

The source repository will be hosted in GitHub and the public web application deployed through Vercel.

## Data-quality principles

Well depth and groundwater depth are different attributes and will never be conflated.

Measurement dates must always be retained.

Unknown values will remain null rather than being inferred.

Duplicate wells from multiple sources will retain source provenance.

Location accuracy will be retained where the source provides it.

Old measurements will never silently be presented as current conditions.

## Disclaimer

The application is an exploratory visualization of publicly available records and is not a professional hydrogeologic assessment, prediction of well yield, guarantee of groundwater availability, or substitute for site-specific investigation.
