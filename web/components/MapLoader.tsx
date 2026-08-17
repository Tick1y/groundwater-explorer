"use client";

import dynamic from "next/dynamic";

// maplibre-gl v6 throws on server import — ssr: false must live in a
// Client Component, which this file is.
const Map = dynamic(() => import("@/components/Map"), { ssr: false });

export default function MapLoader() {
  return <Map />;
}
