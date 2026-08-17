"use client";

import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

type HeatmapMode = "dtw" | "well_depth" | "none";

const MIN_YEAR = 1968;
const MAX_YEAR = 2025;

export default function Map() {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [heatmapMode, setHeatmapMode] = useState<HeatmapMode>("dtw");
  const [minYear, setMinYear] = useState(MIN_YEAR);

  // Initialize map
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    maplibregl.setWorkerUrl("/maplibre-gl-worker.mjs");

    const map = new maplibregl.Map({
      container,
      style: "https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json",
      center: [-112.12, 33.95],
      zoom: 11,
    });

    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl(), "top-right");

    map.on("load", () => {
      map.addSource("wells", {
        type: "geojson",
        data: "/data/wells.geojson",
      });

      // Heatmap: depth to water — monitored wells only.
      // Deeper water (higher DTW) = greater weight = warmer color.
      // 124 data points is sparse; exploratory only.
      map.addLayer({
        id: "wells-heatmap-dtw",
        type: "heatmap",
        source: "wells",
        filter: [">", ["coalesce", ["get", "latest_dtw_ft"], 0], 0],
        paint: {
          "heatmap-weight": [
            "interpolate", ["linear"],
            ["coalesce", ["get", "latest_dtw_ft"], 0],
            0,   0,
            500, 1,
          ],
          "heatmap-intensity": [
            "interpolate", ["linear"], ["zoom"],
            10, 1,
            14, 2,
          ],
          "heatmap-color": [
            "interpolate", ["linear"],
            ["heatmap-density"],
            0,   "rgba(33,102,172,0)",
            0.2, "rgb(103,169,207)",
            0.4, "rgb(209,229,240)",
            0.6, "rgb(253,219,199)",
            0.8, "rgb(239,138,98)",
            1,   "rgb(178,24,43)",
          ],
          "heatmap-radius": [
            "interpolate", ["linear"], ["zoom"],
            10, 25,
            14, 50,
          ],
          "heatmap-opacity": 0.75,
        },
      });

      // Circles colored by well depth — each point reflects its own recorded
      // depth directly. A heatmap was tried first but density artifacts caused
      // shallower clustered wells to appear darker than deeper isolated ones.
      // Color stops calibrated to actual distribution (p25=210, p50=340, p75=460, p90=600).
      map.addLayer({
        id: "wells-depth-circles",
        type: "circle",
        source: "wells",
        filter: [">", ["coalesce", ["get", "well_depth_ft"], 0], 0],
        layout: { visibility: "none" },
        paint: {
          "circle-radius": [
            "interpolate", ["linear"], ["zoom"],
            10, 4,
            14, 7,
          ],
          "circle-color": [
            "interpolate", ["linear"],
            ["coalesce", ["get", "well_depth_ft"], 0],
            0,   "rgb(229,245,224)",
            210, "rgb(161,217,155)",
            340, "rgb(65,171,93)",
            460, "rgb(35,139,69)",
            600, "rgb(0,109,44)",
            900, "rgb(0,68,27)",
          ],
          "circle-stroke-width": 0.5,
          "circle-stroke-color": "#fff",
          "circle-opacity": 0.9,
        },
      });

      // Well circles — drawn on top of the heatmaps
      map.addLayer({
        id: "wells-no-data",
        type: "circle",
        source: "wells",
        filter: ["==", ["get", "measurement_count"], 0],
        paint: {
          "circle-radius": 4,
          "circle-color": "#94a3b8",
          "circle-stroke-width": 1,
          "circle-stroke-color": "#fff",
          "circle-opacity": 0.75,
        },
      });

      map.addLayer({
        id: "wells-with-data",
        type: "circle",
        source: "wells",
        filter: [">", ["get", "measurement_count"], 0],
        paint: {
          "circle-radius": 6,
          "circle-color": "#2563eb",
          "circle-stroke-width": 1.5,
          "circle-stroke-color": "#fff",
          "circle-opacity": 0.9,
        },
      });

      // Click handler
      const handleClick = (e: maplibregl.MapMouseEvent) => {
        const features = map.queryRenderedFeatures(e.point, {
          layers: ["wells-no-data", "wells-with-data", "wells-depth-circles"],
        });
        if (!features.length) return;

        const props = features[0].properties as Record<string, unknown>;
        const geom = features[0].geometry as GeoJSON.Point;

        new maplibregl.Popup({ maxWidth: "300px", className: "well-popup" })
          .setLngLat([geom.coordinates[0], geom.coordinates[1]])
          .setHTML(buildPopupHTML(props))
          .addTo(map);
      };

      map.on("click", "wells-no-data", handleClick);
      map.on("click", "wells-with-data", handleClick);
      map.on("click", "wells-depth-circles", handleClick);

      for (const layer of ["wells-no-data", "wells-with-data", "wells-depth-circles"]) {
        map.on("mouseenter", layer, () => {
          map.getCanvas().style.cursor = "pointer";
        });
        map.on("mouseleave", layer, () => {
          map.getCanvas().style.cursor = "";
        });
      }
    });

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Sync DTW heatmap date filter
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.getLayer("wells-heatmap-dtw")) return;
    map.setFilter("wells-heatmap-dtw", [
      "all",
      [">", ["coalesce", ["get", "latest_dtw_ft"], 0], 0],
      [">=", ["get", "latest_measurement_date"], `${minYear}-01-01`],
    ]);
  }, [minYear]);

  // Sync layer visibility with heatmap mode
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const set = (id: string, visible: boolean) => {
      if (map.getLayer(id)) {
        map.setLayoutProperty(id, "visibility", visible ? "visible" : "none");
      }
    };

    const depthMode = heatmapMode === "well_depth";

    set("wells-heatmap-dtw", heatmapMode === "dtw");
    set("wells-depth-circles", depthMode);
    // Hide standard circles in depth mode — they'd cover the depth colors
    set("wells-no-data", !depthMode);
    set("wells-with-data", !depthMode);
  }, [heatmapMode]);

  return (
    <div style={{ position: "absolute", inset: 0 }}>
      <div ref={containerRef} style={{ width: "100%", height: "100%" }} />
      <Legend
        heatmapMode={heatmapMode}
        onSetMode={setHeatmapMode}
        minYear={minYear}
        onSetMinYear={setMinYear}
      />
    </div>
  );
}

function Legend({
  heatmapMode,
  onSetMode,
  minYear,
  onSetMinYear,
}: {
  heatmapMode: HeatmapMode;
  onSetMode: (mode: HeatmapMode) => void;
  minYear: number;
  onSetMinYear: (year: number) => void;
}) {
  function toggle(mode: "dtw" | "well_depth") {
    onSetMode(heatmapMode === mode ? "none" : mode);
  }

  return (
    <div
      style={{ position: "absolute", bottom: 32, left: 12 }}
      className="bg-white rounded-lg shadow-md px-3 py-2 text-xs text-gray-700 space-y-1.5"
    >
      <div className="font-semibold text-gray-900 mb-1">Wells</div>
      <div className="flex items-center gap-2">
        <span className="inline-block w-3 h-3 rounded-full bg-blue-600 border border-white shadow-sm" />
        With measurements
      </div>
      <div className="flex items-center gap-2">
        <span className="inline-block w-3 h-3 rounded-full bg-slate-400 border border-white shadow-sm" />
        Construction record only
      </div>

      <div className="border-t border-gray-100 pt-1.5 mt-1.5">
        <div className="font-semibold text-gray-900 mb-1.5">Heatmap</div>

        {/* Depth-to-water toggle */}
        <button
          onClick={() => toggle("dtw")}
          className="flex items-center gap-2 cursor-pointer w-full text-left mb-1"
        >
          <span
            className="inline-block w-3 h-3 rounded-sm shrink-0"
            style={{
              background:
                heatmapMode === "dtw"
                  ? "linear-gradient(to right, rgb(103,169,207), rgb(253,219,199), rgb(178,24,43))"
                  : "#e5e7eb",
            }}
          />
          <span className={heatmapMode === "dtw" ? "text-gray-700" : "text-gray-400"}>
            Depth to water
          </span>
        </button>
        {heatmapMode === "dtw" && (
          <div className="flex justify-between text-gray-400 mt-0.5 pl-5 mb-1">
            <span>shallow</span>
            <span>deep</span>
          </div>
        )}

        {/* Well depth toggle */}
        <button
          onClick={() => toggle("well_depth")}
          className="flex items-center gap-2 cursor-pointer w-full text-left"
        >
          <span
            className="inline-block w-3 h-3 rounded-sm shrink-0"
            style={{
              background:
                heatmapMode === "well_depth"
                  ? "linear-gradient(to right, rgb(161,217,155), rgb(65,171,93), rgb(0,68,27))"
                  : "#e5e7eb",
            }}
          />
          <span className={heatmapMode === "well_depth" ? "text-gray-700" : "text-gray-400"}>
            Well depth
          </span>
        </button>
        {heatmapMode === "well_depth" && (
          <div className="flex justify-between text-gray-400 mt-0.5 pl-5">
            <span>shallow</span>
            <span>deep</span>
          </div>
        )}

        <p className="text-gray-400 mt-1.5 pl-5 leading-tight">
          {heatmapMode === "dtw"
            ? <>124 monitored wells only.<br />Exploratory — not interpolated.</>
            : heatmapMode === "well_depth"
            ? <>1,240 wells with depth on record.<br />Each point = actual recorded depth.</>
            : "Click a layer to enable it."}
        </p>
      </div>

      {/* Date filter — only relevant for DTW readings */}
      {heatmapMode === "dtw" && (
        <div className="border-t border-gray-100 pt-1.5 mt-1.5">
          <div className="flex items-center justify-between mb-1">
            <span className="font-semibold text-gray-900">Latest reading since</span>
            <span className="text-gray-500 font-medium tabular-nums">{minYear}</span>
          </div>
          <input
            type="range"
            min={MIN_YEAR}
            max={MAX_YEAR}
            value={minYear}
            onChange={(e) => onSetMinYear(Number(e.target.value))}
            className="w-full accent-blue-600"
          />
          <div className="flex justify-between text-gray-400 mt-0.5">
            <span>{MIN_YEAR}</span>
            <span>{MAX_YEAR}</span>
          </div>
        </div>
      )}
    </div>
  );
}

function fmt(v: unknown): string {
  return v == null ? "—" : String(v);
}

function fmtFt(v: unknown): string {
  if (v == null) return "—";
  const n = Number(v);
  return isNaN(n) ? "—" : `${n.toFixed(0)} ft`;
}

function parseSources(raw: unknown): string {
  try {
    const parsed = JSON.parse(String(raw));
    return Array.isArray(parsed) ? parsed.join(", ") : String(raw);
  } catch {
    return fmt(raw);
  }
}

function buildPopupHTML(props: Record<string, unknown>): string {
  const rows: [string, string][] = [
    ["Type", fmt(props.well_type)],
    ["Well depth", fmtFt(props.well_depth_ft)],
    ["Latest depth to water", fmtFt(props.latest_dtw_ft)],
    ["Measured", fmt(props.latest_measurement_date)],
    ["Measurements on record", fmt(props.measurement_count)],
    ["Basin", fmt(props.basin_name)],
    ["Sub-basin", fmt(props.subbasin_name)],
    ["Source(s)", parseSources(props.sources)],
  ];

  const tableRows = rows
    .map(
      ([label, value]) =>
        `<tr>
          <td class="popup-label">${label}</td>
          <td class="popup-value">${value}</td>
        </tr>`
    )
    .join("");

  return `
    <div class="popup-inner">
      <div class="popup-title">Well ${fmt(props.well_id)}</div>
      <table class="popup-table">${tableRows}</table>
    </div>
  `;
}
