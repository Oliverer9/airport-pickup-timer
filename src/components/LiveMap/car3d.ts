import { MercatorCoordinate, type CustomLayerInterface, type Map as MapLibreMap } from "maplibre-gl";
import * as THREE from "three";
import type { CarPosition } from "@/lib/liveLocation/types";

/** The car is always this long on screen, like in delivery apps. */
const CAR_PIXELS = 64;
const CAR_METRES = 4.4;
type Colours = { body: string; glass: string; tyre: string; light: string; brake: string };

/** Builds a simple car from boxes and cylinders. x is right, y is forward, z is up. */
function buildCar(colours: Colours): THREE.Group {
  const car = new THREE.Group();

  function add(shape: THREE.BufferGeometry, colour: string, x: number, y: number, z: number) {
    const material = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.5, side: THREE.DoubleSide });
    const part = new THREE.Mesh(shape, material);
    part.position.set(x, y, z);
    car.add(part);
  }

  add(new THREE.BoxGeometry(1.8, 4.4, 0.6), colours.body, 0, 0, 0.65);
  add(new THREE.BoxGeometry(1.55, 2.3, 0.6), colours.glass, 0, -0.25, 1.2);
  add(new THREE.BoxGeometry(1.45, 1.7, 0.08), colours.body, 0, -0.25, 1.54);
  for (const x of [-0.6, 0.6]) {
    add(new THREE.BoxGeometry(0.4, 0.1, 0.2), colours.light, x, 2.2, 0.75);
    add(new THREE.BoxGeometry(0.4, 0.1, 0.2), colours.brake, x, -2.2, 0.75);
  }
  for (const x of [-0.85, 0.85]) {
    for (const y of [-1.35, 1.35]) {
      const wheel = new THREE.CylinderGeometry(0.36, 0.36, 0.25, 20);
      wheel.rotateZ(Math.PI / 2);
      add(wheel, colours.tyre, x, y, 0.36);
    }
  }
  return car;
}

/** A map layer that draws the car and moves it smoothly. `glideMs` is the time between two positions. */
export function createCarLayer(colours: Colours, reducedMotion: boolean, glideMs: number) {
  const scene = new THREE.Scene();
  const camera = new THREE.Camera();
  scene.add(buildCar(colours));
  scene.add(new THREE.AmbientLight(0xffffff, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.position.set(-3, -2, 6);
  scene.add(sun);

  let map: MapLibreMap | null = null;
  let renderer: THREE.WebGLRenderer | null = null;
  let from: CarPosition | null = null;
  let to: CarPosition | null = null;
  let startedAt = 0;

  /** Where the car should be drawn right now. */
  function current(): CarPosition | null {
    if (!from || !to) return to;
    const part = Math.min(1, (performance.now() - startedAt) / glideMs);
    const turn = ((to.heading - from.heading + 540) % 360) - 180; // turn the short way round
    return {
      lat: from.lat + (to.lat - from.lat) * part,
      lon: from.lon + (to.lon - from.lon) * part,
      heading: from.heading + turn * part,
    };
  }

  const layer: CustomLayerInterface = {
    id: "car",
    type: "custom",
    renderingMode: "3d",
    onAdd(addedTo, gl) {
      map = addedTo;
      renderer = new THREE.WebGLRenderer({ canvas: addedTo.getCanvas(), context: gl as WebGL2RenderingContext, antialias: true });
      renderer.autoClear = false; // keep the map that is already drawn
    },
    onRemove() {
      scene.traverse((item) => {
        if (item instanceof THREE.Mesh) {
          item.geometry.dispose();
          item.material.dispose();
        }
      });
      renderer?.dispose();
      renderer = null;
      map = null;
    },
    render(_gl, args) {
      const position = current();
      if (!map || !renderer || !position) return;

      const place = MercatorCoordinate.fromLngLat([position.lon, position.lat]);
      const metresPerPixel =
        (40_075_016 * Math.cos((position.lat * Math.PI) / 180)) / (512 * 2 ** map.getZoom());
      const size = (place.meterInMercatorCoordinateUnits() * CAR_PIXELS * metresPerPixel) / CAR_METRES;

      // Put the car on the map, make it the right size, then turn it.
      const model = new THREE.Matrix4()
        .makeTranslation(place.x, place.y, place.z)
        .scale(new THREE.Vector3(size, -size, size)) // on the map, y goes south
        .multiply(new THREE.Matrix4().makeRotationZ((-position.heading * Math.PI) / 180));
      camera.projectionMatrix = new THREE.Matrix4()
        .fromArray(Array.from(args.defaultProjectionData.mainMatrix))
        .multiply(model);

      renderer.resetState();
      renderer.render(scene, camera);
      if (performance.now() - startedAt < glideMs) map.triggerRepaint();
    },
  };

  return {
    layer,
    moveTo(next: CarPosition) {
      from = reducedMotion ? next : (current() ?? next);
      to = next;
      startedAt = performance.now();
      map?.triggerRepaint();
    },
  };
}
