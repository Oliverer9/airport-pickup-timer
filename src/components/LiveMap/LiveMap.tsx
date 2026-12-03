"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { GeoJSONSource, Map as MapLibreMap, Marker, NavigationControl } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/Button";
import type { CarPosition } from "@/lib/liveLocation/types";
import { KEF, type LatLon } from "@/lib/places";
import { createCarLayer } from "./car3d";
import styles from "./LiveMap.module.css";

// Free map, no key. The map's own corner text credits OpenFreeMap and OpenStreetMap.
const MAP_STYLE = "https://tiles.openfreemap.org/styles/dark";

type LiveMapProps = {
  /** What the map shows, for screen readers. */
  label: string;
  car: CarPosition;
  /** The road to draw. Leave out to draw no road. */
  line?: LatLon[];
  /** How often the position changes, so the car glides for that long. */
  updateMs: number;
};

function lineFeature(line: LatLon[]): GeoJSON.Feature {
  return {
    type: "Feature",
    properties: {},
    geometry: { type: "LineString", coordinates: line.map(({ lat, lon }) => [lon, lat]) },
  };
}

/** A map that follows a 3D car. Everything on it must also be written as text next to it. */
export default function LiveMap({ label, car, line, updateMs }: LiveMapProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const carRef = useRef<ReturnType<typeof createCarLayer> | null>(null);
  const firstCar = useRef(car);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState<"follow" | "whole" | "free">("follow");

  // Make the map once.
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let map: MapLibreMap;
    try {
      map = new MapLibreMap({
        container: box,
        style: MAP_STYLE,
        center: [firstCar.current.lon, firstCar.current.lat],
        zoom: 15,
        pitch: 55,
        pixelRatio: Math.min(window.devicePixelRatio, 2), // sharper than this only uses battery
        scrollZoom: false, // the mouse wheel scrolls the page; zoom with the buttons or two fingers
        attributionControl: { compact: false },
        locale: { "Map.Title": label },
      });
    } catch {
      setFailed(true); // no WebGL on this device
      return;
    }
    mapRef.current = map;
    map.addControl(new NavigationControl({ showCompass: false }), "top-right");
    // When the person moves or zooms the map, stop following the car.
    for (const name of ["dragstart", "zoomstart", "rotatestart", "pitchstart"] as const) {
      map.on(name, (event) => {
        if (event.originalEvent) setView("free");
      });
    }
    const airport = new Marker({ color: token("--color-success") }).setLngLat([KEF.lon, KEF.lat]).addTo(map);
    airport.getElement().setAttribute("aria-hidden", "true"); // the text says where the car is going

    let loaded = false;
    const tooSlow = setTimeout(() => !loaded && setFailed(true), 15_000);
    map.on("load", () => {
      loaded = true;
      clearTimeout(tooSlow);
      map.addSource("road", { type: "geojson", data: lineFeature([]) });
      map.addLayer({
        id: "road",
        type: "line",
        source: "road",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": token("--color-accent"), "line-width": 6 },
      });
      const carLayer = createCarLayer(
        {
          body: token("--color-text"),
          glass: token("--color-surface"),
          tyre: token("--color-bg"),
          light: token("--color-accent"),
          brake: token("--color-danger"),
        },
        reducedMotion,
        updateMs,
      );
      carLayer.moveTo(firstCar.current);
      map.addLayer(carLayer.layer);
      carRef.current = carLayer;
      setFailed(false);
      setReady(true);
    });

    return () => {
      clearTimeout(tooSlow);
      map.remove();
      mapRef.current = null;
      carRef.current = null;
    };
  }, [label, updateMs]);

  useEffect(() => {
    if (ready) (mapRef.current?.getSource("road") as GeoJSONSource | undefined)?.setData(lineFeature(line ?? []));
  }, [ready, line]);

  useEffect(() => {
    if (ready) carRef.current?.moveTo(car);
  }, [ready, car]);

  // Follow the car, leave the map alone, or show the car and the airport together. The map skips
  // the animation by itself for people who asked for less motion.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || view === "free") return;
    if (view === "whole") {
      map.fitBounds(
        [
          [Math.min(car.lon, KEF.lon), Math.min(car.lat, KEF.lat)],
          [Math.max(car.lon, KEF.lon), Math.max(car.lat, KEF.lat)],
        ],
        { padding: 56, pitch: 0, bearing: 0, maxZoom: 15 },
      );
    } else {
      map.easeTo({ center: [car.lon, car.lat], zoom: 15, pitch: 55, bearing: car.heading, duration: updateMs, easing: (part) => part });
    }
  }, [ready, car, view, updateMs]);

  return (
    <div className={styles.wrap}>
      {failed ? <p className={styles.failed}>The map can&apos;t be shown right now. You can still use the text below.</p> : null}
      <div ref={boxRef} className={styles.map} hidden={failed} />
      {failed ? null : (
        <div className={styles.views}>
          <Button variant="secondary" aria-pressed={view === "follow"} onClick={() => setView("follow")}>
            Follow car
          </Button>
          <Button variant="secondary" aria-pressed={view === "whole"} onClick={() => setView("whole")}>
            Show whole trip
          </Button>
        </div>
      )}
    </div>
  );
}
