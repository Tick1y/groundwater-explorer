"use client";

import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

type YearRange = [number, number];

const MIN_YEAR = 1941;
const MAX_YEAR = 2025;

const ALL_WELL_TYPES = [
  { value: "EXEMPT",                       label: "Exempt",                        count: 1043 },
  { value: "EXEMPT - DOMESTIC STOCK",      label: "Exempt — Domestic / Stock",     count: 219  },
  { value: "GWSI",                          label: "GWSI monitoring site",          count: 141  },
  { value: "INDEX",                         label: "GWSI index well",               count: 11   },
  { value: "NON-EXEMPT",                    label: "Non-exempt",                    count: 10   },
  { value: "ENV - MONITOR OR PIEZOMETER",   label: "Env. monitor / piezometer",     count: 3    },
  { value: "EXEMPT - NON-DOMESTIC",         label: "Exempt — Non-domestic",         count: 2    },
  { value: "SPCL - GEOTHERMAL HEAT PUMP",   label: "Geothermal heat pump",          count: 1    },
  { value: "NON-EXEMPT - WITHDRAWAL PERMIT",label: "Non-exempt — Withdrawal permit",count: 1    },
];

const DEFINITIONS = [
  {
    term: "Exempt well",
    def: "Pumps ≤35 gal/min for non-irrigation use. No ADWR withdrawal permit required (A.R.S. §45-454). The most common type in residential areas.",
  },
  {
    term: "Exempt — Domestic / Stock",
    def: "Same small-volume exemption, specifically for household or livestock watering.",
  },
  {
    term: "Non-exempt well",
    def: "Exceeds the exempt threshold. Requires an ADWR withdrawal permit. Typically irrigation or commercial.",
  },
  {
    term: "GWSI monitoring site",
    def: "A site in ADWR's Groundwater Site Inventory. Tracked for water-level measurements; may or may not be a production well.",
  },
  {
    term: "GWSI index well",
    def: "A well selected by ADWR for long-term aquifer monitoring. Typically has the longest measurement history.",
  },
  {
    term: "Env. monitor / piezometer",
    def: "Not a production well. Installed to measure groundwater levels for environmental monitoring.",
  },
  {
    term: "DTW zones (colored areas)",
    def: "Each colored zone shows the area closest to one monitoring well. The fill color is that well's latest depth-to-water reading — no interpolation between wells. Large zones = sparse monitoring coverage.",
  },
  {
    term: "Depth to water (DTW)",
    def: "Distance from the ground surface down to the water surface, in feet. Higher DTW = water is harder to reach.",
  },
  {
    term: "Well depth",
    def: "Total drilled depth of the well, in feet. Not the same as DTW — a deep well may have shallow water.",
  },
];

// Build construction-date filter expression.
// Priority: date_installed → date_drilled → latest_measurement_date (proxy).
// When showUndated is true, wells with no date of any kind are always included.
function buildConstructionDateFilter(minYear: number, maxYear: number, showUndated: boolean) {
  const minDate = `${minYear}-01-01`;
  const maxDate = `${maxYear}-12-31`;
  const noDateBranch = showUndated
    ? [["all",
        ["==", ["get", "date_installed"], null],
        ["==", ["get", "date_drilled"], null],
        ["==", ["get", "latest_measurement_date"], null],
      ]]
    : [];
  return [
    "any",
    ...noDateBranch,
    ["all",
      ["!=", ["get", "date_installed"], null],
      [">=", ["get", "date_installed"], minDate],
      ["<=", ["get", "date_installed"], maxDate],
    ],
    ["all",
      ["==", ["get", "date_installed"], null],
      ["!=", ["get", "date_drilled"], null],
      [">=", ["get", "date_drilled"], minDate],
      ["<=", ["get", "date_drilled"], maxDate],
    ],
    ["all",
      ["==", ["get", "date_installed"], null],
      ["==", ["get", "date_drilled"], null],
      ["!=", ["get", "latest_measurement_date"], null],
      [">=", ["get", "latest_measurement_date"], minDate],
      ["<=", ["get", "latest_measurement_date"], maxDate],
    ],
  ];
}

export default function Map() {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);

  // Overlay toggles — independent, both can be on simultaneously
  const [showDtw, setShowDtw] = useState(true);
  const [showWellDepth, setShowWellDepth] = useState(false);

  const [yearRange, setYearRange] = useState<YearRange>([MIN_YEAR, MAX_YEAR]);
  const [showUndated, setShowUndated] = useState(true);
  const [selectedTypes, setSelectedTypes] = useState<string[]>(
    ALL_WELL_TYPES.map((t) => t.value)
  );

  // Well search
  const [searchText, setSearchText] = useState("");
  const [searchError, setSearchError] = useState<string | null>(null);
  const popupRef = useRef<maplibregl.Popup | null>(null);

  function searchWell(query: string) {
    const map = mapRef.current;
    if (!map || !query.trim()) return;

    const q = query.trim();
    const features = map.querySourceFeatures("wells");
    const match = features.find(
      (f) => String(f.properties?.well_id) === q
    );

    if (!match || match.geometry.type !== "Point") {
      setSearchError(`Well "${q}" not found`);
      return;
    }

    setSearchError(null);

    const [lng, lat] = match.geometry.coordinates;
    map.flyTo({ center: [lng, lat], zoom: 15, duration: 1200 });

    // Close any existing popup
    popupRef.current?.remove();

    // Open popup after the fly animation settles
    map.once("moveend", () => {
      const props = match.properties as Record<string, unknown>;
      const popup = new maplibregl.Popup({ maxWidth: "300px", className: "well-popup" })
        .setLngLat([lng, lat])
        .setHTML(buildPopupHTML(props))
        .addTo(map);
      popupRef.current = popup;
    });
  }

  // Initialize map
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    maplibregl.setWorkerUrl("/maplibre-gl-worker.mjs");

    const map = new maplibregl.Map({
      container,
      style: `https://api.maptiler.com/maps/outdoor-v2/style.json?key=${process.env.NEXT_PUBLIC_MAPTILER_KEY}`,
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

      // ── Voronoi fill: depth to water ─────────────────────────────────────
      // Each polygon is the area closest to one DTW monitoring well.
      // Fill color encodes that well's latest DTW reading directly.
      // No interpolation — large polygons = data gaps, not invented values.
      // Calibrated to p10≈30, p25≈80, p50≈170, p75≈280, p90≈360 ft.
      map.addSource("dtw-voronoi", {
        type: "geojson",
        data: "/data/dtw_voronoi.geojson",
      });

      map.addLayer({
        id: "dtw-voronoi-fill",
        type: "fill",
        source: "dtw-voronoi",
        paint: {
          "fill-color": [
            "interpolate", ["linear"], ["get", "latest_dtw_ft"],
            0,   "rgb(209,229,240)",
            80,  "rgb(103,169,207)",
            170, "rgb(253,219,199)",
            280, "rgb(239,138,98)",
            360, "rgb(178,24,43)",
          ],
          "fill-opacity": 0.25,
        },
      });

      map.addLayer({
        id: "dtw-voronoi-stroke",
        type: "line",
        source: "dtw-voronoi",
        paint: {
          "line-color": "#fff",
          "line-width": 0.75,
          "line-opacity": 0.6,
        },
      });

      // ── Well depth circles ───────────────────────────────────────────────
      // Construction-only wells (no measurements) with a recorded depth.
      // Color encodes each well's own depth directly — avoids density
      // artifacts of heatmaps. Calibrated to p25=210, p50=340, p75=460, p90=600.
      map.addLayer({
        id: "wells-depth-circles",
        type: "circle",
        source: "wells",
        filter: [
          "all",
          ["==", ["get", "measurement_count"], 0],
          [">", ["coalesce", ["get", "well_depth_ft"], 0], 0],
        ],
        layout: { visibility: "none" },
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 4, 14, 8],
          "circle-color": [
            "interpolate", ["linear"], ["get", "well_depth_ft"],
            100, "rgb(229,245,224)",
            210, "rgb(186,228,179)",
            340, "rgb(116,196,118)",
            460, "rgb(49,163,84)",
            600, "rgb(0,109,44)",
            900, "rgb(0,68,27)",
          ],
          "circle-stroke-width": 0.75,
          "circle-stroke-color": "#fff",
          "circle-opacity": 0.9,
        },
      });

      // ── Gray dots: construction-only wells with no depth recorded ────────
      map.addLayer({
        id: "wells-no-data",
        type: "circle",
        source: "wells",
        filter: [
          "all",
          ["==", ["get", "measurement_count"], 0],
          ["==", ["coalesce", ["get", "well_depth_ft"], 0], 0],
        ],
        layout: { visibility: "none" },
        paint: {
          "circle-radius": 4,
          "circle-color": "#94a3b8",
          "circle-stroke-width": 1,
          "circle-stroke-color": "#fff",
          "circle-opacity": 0.75,
        },
      });

      // ── Blue dots: monitored wells (have water-level readings) ───────────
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

      for (const layer of ["wells-no-data", "wells-with-data", "wells-depth-circles"]) {
        map.on("click", layer, handleClick);
        map.on("mouseenter", layer, () => { map.getCanvas().style.cursor = "pointer"; });
        map.on("mouseleave", layer, () => { map.getCanvas().style.cursor = ""; });
      }
    });

    return () => { map.remove(); mapRef.current = null; };
  }, []);

  // Sync all layers whenever any filter state changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const [minYear, maxYear] = yearRange;
    const minDate = `${minYear}-01-01`;
    const maxDate = `${maxYear}-12-31`;

    const set = (id: string, visible: boolean) => {
      if (map.getLayer(id))
        map.setLayoutProperty(id, "visibility", visible ? "visible" : "none");
    };

    const typeFilter: maplibregl.FilterSpecification = selectedTypes.length === 0
      ? false
      : ["in", ["get", "well_type"], ["literal", selectedTypes]];

    // DTW voronoi — visibility follows showDtw
    // The voronoi GeoJSON is pre-filtered to wells with DTW readings;
    // we filter here by latest_measurement_date to match the date slider.
    set("dtw-voronoi-fill", showDtw);
    set("dtw-voronoi-stroke", showDtw);
    const dtwDateFilter: maplibregl.FilterSpecification = [
      "all",
      [">=", ["get", "latest_measurement_date"], minDate],
      ["<=", ["get", "latest_measurement_date"], maxDate],
    ];
    if (map.getLayer("dtw-voronoi-fill"))
      map.setFilter("dtw-voronoi-fill", dtwDateFilter);
    if (map.getLayer("dtw-voronoi-stroke"))
      map.setFilter("dtw-voronoi-stroke", dtwDateFilter);

    // Blue dots — DTW layer
    set("wells-with-data", showDtw);
    if (map.getLayer("wells-with-data")) {
      map.setFilter("wells-with-data", ["all",
        [">", ["get", "measurement_count"], 0],
        [">=", ["get", "latest_measurement_date"], minDate],
        ["<=", ["get", "latest_measurement_date"], maxDate],
        typeFilter,
      ] as maplibregl.FilterSpecification);
    }

    // Construction date filter (for well-depth layers)
    const constrFilter = buildConstructionDateFilter(minYear, maxYear, showUndated) as unknown as maplibregl.FilterSpecification;

    // Depth-colored circles — construction-only wells with recorded depth
    set("wells-depth-circles", showWellDepth);
    if (map.getLayer("wells-depth-circles")) {
      map.setFilter("wells-depth-circles", ["all",
        ["==", ["get", "measurement_count"], 0],
        [">", ["coalesce", ["get", "well_depth_ft"], 0], 0],
        constrFilter,
        typeFilter,
      ] as maplibregl.FilterSpecification);
    }

    // Gray dots — construction-only wells with no depth recorded
    set("wells-no-data", showWellDepth);
    if (map.getLayer("wells-no-data")) {
      map.setFilter("wells-no-data", ["all",
        ["==", ["get", "measurement_count"], 0],
        ["==", ["coalesce", ["get", "well_depth_ft"], 0], 0],
        constrFilter,
        typeFilter,
      ] as maplibregl.FilterSpecification);
    }
  }, [showDtw, showWellDepth, yearRange, showUndated, selectedTypes]);

  return (
    <div style={{ position: "absolute", inset: 0 }}>
      <div ref={containerRef} style={{ width: "100%", height: "100%" }} />
      <WellSearch
        searchText={searchText}
        onSearchText={setSearchText}
        onSubmit={searchWell}
        error={searchError}
      />
      <Legend
        showDtw={showDtw}
        onSetShowDtw={setShowDtw}
        showWellDepth={showWellDepth}
        onSetShowWellDepth={setShowWellDepth}
        yearRange={yearRange}
        onSetYearRange={setYearRange}
        showUndated={showUndated}
        onSetShowUndated={setShowUndated}
        selectedTypes={selectedTypes}
        onSetSelectedTypes={setSelectedTypes}
      />
      <DefinitionsPanel />
    </div>
  );
}

// ── Well search ─────────────────────────────────────────────────────────────

function WellSearch({
  searchText, onSearchText, onSubmit, error,
}: {
  searchText: string; onSearchText: (v: string) => void;
  onSubmit: (q: string) => void; error: string | null;
}) {
  return (
    <div
      style={{ position: "absolute", top: 12, left: "50%", transform: "translateX(-50%)" }}
      className="bg-white rounded-lg shadow-md px-3 py-2 text-xs"
    >
      <form
        onSubmit={(e) => { e.preventDefault(); onSubmit(searchText); }}
        className="flex items-center gap-2"
      >
        <input
          type="text"
          value={searchText}
          onChange={(e) => onSearchText(e.target.value)}
          placeholder="Search well ID..."
          className="border border-gray-200 rounded px-2 py-1 text-xs w-44 outline-none focus:border-blue-400"
        />
        <button
          type="submit"
          className="bg-blue-600 text-white rounded px-2 py-1 text-xs font-medium cursor-pointer hover:bg-blue-700"
        >
          Go
        </button>
      </form>
      {error && <p className="text-red-500 mt-1">{error}</p>}
    </div>
  );
}

// ── Dual-handle range slider ──────────────────────────────────────────────────

function DualRangeSlider({
  min, max, range, onChange, color,
}: {
  min: number; max: number; range: YearRange;
  onChange: (range: YearRange) => void; color: string;
}) {
  const [minVal, maxVal] = range;
  const span = max - min;
  const minPct = ((minVal - min) / span) * 100;
  const maxPct = ((maxVal - min) / span) * 100;

  return (
    <div style={{ position: "relative", height: 20 }}>
      <div style={{
        position: "absolute", top: "50%", left: 0, right: 0,
        height: 4, background: "#e5e7eb", borderRadius: 2, transform: "translateY(-50%)",
      }}>
        <div style={{
          position: "absolute", height: "100%", background: color,
          left: `${minPct}%`, right: `${100 - maxPct}%`, borderRadius: 2,
        }} />
      </div>
      <input
        type="range" min={min} max={max} value={minVal}
        onChange={(e) => onChange([Math.min(Number(e.target.value), maxVal - 1), maxVal])}
        className="dual-range-input"
        style={{ color, zIndex: minVal > max - 10 ? 5 : 4 }}
      />
      <input
        type="range" min={min} max={max} value={maxVal}
        onChange={(e) => onChange([minVal, Math.max(Number(e.target.value), minVal + 1)])}
        className="dual-range-input"
        style={{ color, zIndex: minVal > max - 10 ? 4 : 5 }}
      />
    </div>
  );
}

// ── Legend ────────────────────────────────────────────────────────────────────

function Legend({
  showDtw, onSetShowDtw,
  showWellDepth, onSetShowWellDepth,
  yearRange, onSetYearRange,
  showUndated, onSetShowUndated,
  selectedTypes, onSetSelectedTypes,
}: {
  showDtw: boolean; onSetShowDtw: (v: boolean) => void;
  showWellDepth: boolean; onSetShowWellDepth: (v: boolean) => void;
  yearRange: YearRange; onSetYearRange: (r: YearRange) => void;
  showUndated: boolean; onSetShowUndated: (v: boolean) => void;
  selectedTypes: string[]; onSetSelectedTypes: (t: string[]) => void;
}) {
  const [typesOpen, setTypesOpen] = useState(false);
  const [minYear, maxYear] = yearRange;
  const allSelected = selectedTypes.length === ALL_WELL_TYPES.length;

  function toggleType(value: string) {
    onSetSelectedTypes(
      selectedTypes.includes(value)
        ? selectedTypes.filter((t) => t !== value)
        : [...selectedTypes, value]
    );
  }

  function toggleAll() {
    onSetSelectedTypes(allSelected ? [] : ALL_WELL_TYPES.map((t) => t.value));
  }

  return (
    <div
      style={{ position: "absolute", bottom: 32, left: 12, maxHeight: "calc(100vh - 80px)" }}
      className="bg-white rounded-lg shadow-md px-3 py-2 text-xs text-gray-700 overflow-y-auto"
    >
      {/* ── Overlays ─────────────────────────────────────────────── */}
      <div className="font-semibold text-gray-900 mb-1.5">Overlays</div>

      {/* DTW toggle */}
      <label className="flex items-center gap-2 cursor-pointer mb-1">
        <input
          type="checkbox" checked={showDtw}
          onChange={(e) => onSetShowDtw(e.target.checked)}
          className="accent-blue-600"
        />
        <span
          className="inline-block w-3 h-3 rounded-sm shrink-0"
          style={{
            background: showDtw
              ? "linear-gradient(to right, rgb(209,229,240), rgb(103,169,207), rgb(253,219,199), rgb(239,138,98), rgb(178,24,43))"
              : "#e5e7eb",
          }}
        />
        <span className={showDtw ? "text-gray-700" : "text-gray-400"}>Depth to water</span>
      </label>
      {showDtw && (
        <div className="flex justify-between text-gray-400 pl-10 mb-1">
          <span>near surface</span><span>very deep</span>
        </div>
      )}

      {/* Well depth toggle */}
      <label className="flex items-center gap-2 cursor-pointer">
        <input
          type="checkbox" checked={showWellDepth}
          onChange={(e) => onSetShowWellDepth(e.target.checked)}
          className="accent-green-700"
        />
        <span
          className="inline-block w-3 h-3 rounded-sm shrink-0"
          style={{
            background: showWellDepth
              ? "linear-gradient(to right, rgb(186,228,179), rgb(49,163,84), rgb(0,68,27))"
              : "#e5e7eb",
          }}
        />
        <span className={showWellDepth ? "text-gray-700" : "text-gray-400"}>Well depth</span>
      </label>
      {showWellDepth && (
        <div className="flex justify-between text-gray-400 pl-10 mt-0.5">
          <span>shallow</span><span>deep</span>
        </div>
      )}

      {/* Undated checkbox — only relevant for well depth */}
      {showWellDepth && (
        <label className="flex items-center gap-2 pl-10 mt-1 cursor-pointer select-none">
          <input
            type="checkbox" checked={showUndated}
            onChange={(e) => onSetShowUndated(e.target.checked)}
            className="accent-green-700"
          />
          <span className="text-gray-500">Show undated wells (224)</span>
        </label>
      )}

      {/* Legend dot key */}
      <div className="border-t border-gray-100 pt-1.5 mt-1.5 space-y-1">
        <div className="font-semibold text-gray-900 mb-1">Map key</div>
        {showDtw && (
          <>
            <div className="flex items-center gap-2">
              <span className="inline-block w-3 h-3 rounded-sm shrink-0 opacity-70" style={{ background: "rgb(239,138,98)" }} />
              DTW zone (nearest reading)
            </div>
            <div className="flex items-center gap-2">
              <span className="inline-block w-3 h-3 rounded-full bg-blue-600 border border-white shadow-sm shrink-0" />
              Monitoring well
            </div>
          </>
        )}
        {showWellDepth && (
          <>
            <div className="flex items-center gap-2">
              <span className="inline-block w-3 h-3 rounded-full shrink-0" style={{ background: "rgb(49,163,84)", border: "1px solid #fff", boxShadow: "0 1px 2px rgba(0,0,0,.15)" }} />
              Construction-only, depth known
            </div>
            <div className="flex items-center gap-2">
              <span className="inline-block w-3 h-3 rounded-full bg-slate-400 border border-white shadow-sm shrink-0" />
              Construction-only, depth unknown
            </div>
          </>
        )}
        {!showDtw && !showWellDepth && (
          <p className="text-gray-400">Enable an overlay above to show wells.</p>
        )}
      </div>

      {/* ── Date range ───────────────────────────────────────────── */}
      <div className="border-t border-gray-100 pt-1.5 mt-1.5">
        <div className="flex items-center justify-between mb-1">
          <span className="font-semibold text-gray-900">Date range</span>
          <span className="text-gray-500 font-medium tabular-nums">{minYear}–{maxYear}</span>
        </div>
        <DualRangeSlider
          min={MIN_YEAR} max={MAX_YEAR} range={yearRange}
          onChange={onSetYearRange} color="#6b7280"
        />
        <div className="flex justify-between text-gray-400 mt-0.5">
          <span>{MIN_YEAR}</span><span>{MAX_YEAR}</span>
        </div>
        <p className="text-gray-400 mt-1 leading-tight">
          {showDtw && !showWellDepth && "Filters blue dots and heatmap by reading date."}
          {showWellDepth && !showDtw && "Filters construction dots by construction date."}
          {showDtw && showWellDepth && "Filters each overlay by its own date type."}
          {!showDtw && !showWellDepth && "Applies when an overlay is active."}
        </p>
      </div>

      {/* ── Well type filter ──────────────────────────────────────── */}
      <div className="border-t border-gray-100 pt-1.5 mt-1.5">
        <button
          onClick={() => setTypesOpen((o) => !o)}
          className="flex items-center justify-between w-full cursor-pointer"
        >
          <span className="font-semibold text-gray-900">Well types</span>
          <span className="text-gray-400 ml-2">{typesOpen ? "▲" : "▼"}</span>
        </button>
        {!typesOpen && (
          <p className="text-gray-400 mt-0.5">
            {selectedTypes.length === ALL_WELL_TYPES.length
              ? "All types shown"
              : `${selectedTypes.length} / ${ALL_WELL_TYPES.length} types shown`}
          </p>
        )}
        {typesOpen && (
          <div className="mt-1 space-y-0.5">
            <label className="flex items-center gap-2 cursor-pointer text-gray-500 mb-1">
              <input type="checkbox" checked={allSelected} onChange={toggleAll} />
              <span className="font-medium">{allSelected ? "Deselect all" : "Select all"}</span>
            </label>
            {ALL_WELL_TYPES.map((t) => (
              <label key={t.value} className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={selectedTypes.includes(t.value)}
                  onChange={() => toggleType(t.value)}
                />
                <span className={selectedTypes.includes(t.value) ? "text-gray-700" : "text-gray-400"}>
                  {t.label}
                </span>
                <span className="text-gray-300 ml-auto">{t.count}</span>
              </label>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Definitions panel ─────────────────────────────────────────────────────────

function DefinitionsPanel() {
  const [open, setOpen] = useState(false);

  return (
    <div style={{ position: "absolute", bottom: 32, right: 12 }}>
      {open && (
        <div className="bg-white rounded-lg shadow-md px-3 py-2 text-xs text-gray-700 mb-2"
          style={{ width: 260, maxHeight: "calc(100vh - 120px)", overflowY: "auto" }}
        >
          <div className="font-semibold text-gray-900 mb-2">Key definitions</div>
          {DEFINITIONS.map((d) => (
            <div key={d.term} className="mb-2">
              <div className="font-medium text-gray-800">{d.term}</div>
              <div className="text-gray-500 leading-tight mt-0.5">{d.def}</div>
            </div>
          ))}
        </div>
      )}
      <button
        onClick={() => setOpen((o) => !o)}
        className="bg-white rounded-lg shadow-md px-3 py-1.5 text-xs font-medium text-gray-700 cursor-pointer w-full text-center"
      >
        {open ? "Hide definitions" : "ℹ Key definitions"}
      </button>
    </div>
  );
}

// ── Helpers ───────────────────────────────────────────────────────────────────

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
    ["Constructed", fmt(props.date_installed ?? props.date_drilled)],
    ["Latest depth to water", fmtFt(props.latest_dtw_ft)],
    ["Measured", fmt(props.latest_measurement_date)],
    ["Measurements on record", fmt(props.measurement_count)],
    ["Basin", fmt(props.basin_name)],
    ["Sub-basin", fmt(props.subbasin_name)],
    ["Source(s)", parseSources(props.sources)],
  ];

  const tableRows = rows
    .map(([label, value]) =>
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
