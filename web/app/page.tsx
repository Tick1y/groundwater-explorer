import MapLoader from "@/components/MapLoader";

export default function Home() {
  return (
    <div style={{ position: "relative", width: "100%", height: "100dvh", overflow: "hidden" }}>
      <MapLoader />
      <header
        style={{ position: "absolute", top: 12, left: 12, zIndex: 10 }}
        className="bg-white rounded-lg shadow-md px-4 py-2"
      >
        <h1 className="text-sm font-semibold text-gray-900">
          85087 Groundwater Explorer
        </h1>
        <p className="text-xs text-gray-500">
          ADWR Wells 55 · ADWR GWSI · USGS NWIS
        </p>
      </header>
    </div>
  );
}
