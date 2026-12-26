import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { buildDiver } from "./diver";
import { models, part } from "./models";

/**
 * A year with no commits: your diver drifts under an open chute with nothing in the way, balloons going past.
 * Its own small renderer, made the first time it's needed and only drawing while it's on screen.
 */
export function clearSky(canvas: HTMLCanvasElement) {
  let renderer: THREE.WebGLRenderer | undefined;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const rig = new THREE.Group(), diver = buildDiver();
  const chute = part(models.props, "chute");
  // The game hangs the diver like this under an open canopy (see World.render).
  diver.group.rotation.x = Math.PI / 2;
  // Smaller than in the game, so the person reads at this size.
  chute.scale.setScalar(0.5);
  chute.position.y = 0.62;
  rig.add(diver.group, chute);
  const balloons = ["balloon0", "balloon1"].map((name, i) => {
    const b = part(models.props, name);
    const box = new THREE.Box3().setFromObject(b);
    b.scale.setScalar(1.6 / Math.max(0.01, box.max.y - box.min.y)); // about a person tall, far behind
    b.userData.lane = i ? 2.2 : -2.3;
    b.userData.phase = i ? 0.55 : 0;
    return b;
  });
  scene.add(rig, ...balloons, new THREE.HemisphereLight(0xbfe3ff, 0xd9c48f, 1.6));
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
  sun.position.set(3, 6, 5);
  scene.add(sun);
  // Frame the diver and chute together.
  const box = new THREE.Box3().setFromObject(rig), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
  const look = mid.clone();
  camera.position.set(mid.x, mid.y + size.y * 0.1, mid.z + size.y * 2.7);
  camera.lookAt(look);

  let frame = 0, shown = false;
  const draw = (now: number) => {
    const t = now / 1000, calm = still.matches ? 0 : 1;
    rig.position.y = Math.sin(t * 0.9) * 0.08 * calm;
    rig.rotation.z = Math.sin(t * 0.7) * 0.07 * calm;
    rig.rotation.y = Math.sin(t * 0.33) * 0.5 * calm + 0.35;
    diver.fly(t * calm, 1, 0, { x: 0, z: 0 });
    for (const b of balloons) {
      const u = (t * 0.06 + b.userData.phase) % 1; // rise past and come round again
      b.position.set(b.userData.lane, look.y - 2.6 + (still.matches ? 0.5 + b.userData.phase * 0.6 : u) * 5.2, -3.5);
      b.rotation.y = t * 0.2;
    }
    renderer!.render(scene, camera);
    if (shown && calm) frame = requestAnimationFrame(draw);
  };
  const fit = () => {
    if (!renderer) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  addEventListener("resize", () => { if (shown) { fit(); if (still.matches) draw(performance.now()); } });

  return {
    show() {
      if (!renderer) {
        renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.05;
        const pmrem = new THREE.PMREMGenerator(renderer);
        scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        scene.environmentIntensity = 0.6;
        pmrem.dispose();
      }
      shown = true;
      fit();
      cancelAnimationFrame(frame);
      draw(performance.now());
    },
    hide() { shown = false; cancelAnimationFrame(frame); },
  };
}
