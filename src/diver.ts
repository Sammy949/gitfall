import * as THREE from "three";
import { models, pieces } from "./models";

export type Stance = { arms: [number, number]; spread: number; elbows: number; legs: [number, number]; knees: [number, number] };

// Modelled standing up; the game wants them lying face down, head towards -z.
const LIE = new THREE.Matrix4().set(-1, 0, 0, 0, 0, 0, -1, 0, 0, -1, 0, 0, 0, 0, 0, 1);
const SPREAD = 0.8, STRIDE = 0.12; // the pose they were modelled in
const wind = { value: 0 }, air = { value: 0 };

type Paint = { suit: number; panel?: number };
function dress(material: THREE.MeshStandardMaterial, p: Paint | undefined, cloth: boolean) {
  const m = material.clone();
  if (p && material.name === "suit") m.color.set(p.suit);
  if (p?.panel !== undefined && material.name === "panel") m.color.set(p.panel);
  if (material.name === "visor") { m.envMapIntensity = 2.2; }
  // Wind runs over loose cloth.
  if (cloth && ["suit", "panel", "trim"].includes(material.name)) {
    m.onBeforeCompile = (s) => {
      s.uniforms.uNow = wind; s.uniforms.uAir = air;
      s.vertexShader = `uniform float uNow; uniform float uAir;\n${s.vertexShader}`.replace("#include <begin_vertex>", `#include <begin_vertex>
        transformed += normal*uAir*(sin(position.z*31.+uNow*37.+position.x*17.)*.0065+sin(position.z*67.-uNow*53.+position.y*29.)*.0035);`);
    };
    m.customProgramCacheKey = () => "cloth";
  }
  return m;
}

function solid(name: string, p?: Paint, offset = new THREE.Vector3()) {
  const g = new THREE.Group();
  for (const { geometry, material } of pieces(models.diver, name, new THREE.Matrix4().makeTranslation(offset).multiply(LIE))) {
    const mesh = new THREE.Mesh(geometry, dress(material, p, false));
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
  }
  return g;
}
const PACK = new THREE.Vector3(0, 0.27, 0.02);
export const buildPack = (p?: Paint) => solid("pack", p, PACK.clone().negate());

/** Lying face down, head towards -z: the shape you see from above. */
export function buildDiver(p?: Paint) {
  const group = new THREE.Group();
  group.rotation.order = "YXZ";
  const bones: Record<string, THREE.Bone> = {};
  const bone = (name: string, parent: THREE.Object3D, x: number, y: number, z: number) => {
    const b = new THREE.Bone(); b.name = name; b.position.set(x, y, z); parent.add(b);
    return (bones[name] = b);
  };
  const torso = bone("torso", group, 0, 0, 0);
  const arms: THREE.Bone[] = [], fores: THREE.Bone[] = [], legs: THREE.Bone[] = [], shins: THREE.Bone[] = [];
  [-1, 1].forEach((side, i) => {
    arms.push(bone(`arm${i}`, torso, side * 0.27, 0.03, -0.3)); fores.push(bone(`fore${i}`, arms[i], 0, 0, -0.46));
    legs.push(bone(`leg${i}`, torso, side * 0.15, 0, 0.45)); shins.push(bone(`shin${i}`, legs[i], 0, 0, -0.56));
    arms[i].rotation.y = -side * (Math.PI - SPREAD);
    legs[i].rotation.y = Math.PI + side * STRIDE;
  });
  group.updateMatrixWorld(true);
  let order: string[] = [];
  models.diver.traverse((o) => { if (o instanceof THREE.SkinnedMesh) order = o.skeleton.bones.map((b) => b.name); });
  const skeleton = new THREE.Skeleton(order.map((n) => bones[n]));
  for (const { geometry, material } of pieces(models.diver, "skin", LIE)) {
    const mesh = new THREE.SkinnedMesh(geometry, dress(material, p, true));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    group.add(mesh);
    mesh.bind(skeleton, new THREE.Matrix4());
  }
  const neck = new THREE.Group(); neck.position.set(0, 0, -0.5);
  neck.add(solid("head", p, new THREE.Vector3(0, 0, 0.5)));
  const pack = new THREE.Group();
  const bag = buildPack(p); bag.position.copy(PACK);
  pack.add(bag, solid("harness", p));
  // A stolen one, strapped on below your own.
  const spare = buildPack({ suit: 0x2a66d8, panel: 0x1c3f94 });
  spare.scale.setScalar(0.62); spare.position.set(0, 0.27, 0.56);
  spare.visible = false;
  torso.add(neck, pack, spare);
  group.scale.setScalar(1.15);

  const mix = THREE.MathUtils.lerp;
  return {
    group, pack, spare,
    /** In the air. upright 0 is spread out flat, 1 hangs under the parachute. squat bends the knees on landing. */
    /** dive 0..1 sweeps arms and legs back for speed. rock is the wobble after a near miss. */
    fly(now: number, upright: number, tumble: number, input: { x: number; z: number }, dive = 0, rock = 0, squat = 0) {
      const swept = dive * (1 - upright), reach = 1 - swept * 0.35;
      wind.value = now; air.value = 1 - upright * 0.8;
      neck.rotation.set(mix(0.62, 0.1, upright) - input.z * 0.25 + (tumble ? Math.sin(now * 9) * 0.4 : 0), -input.x * 0.5, 0);
      torso.rotation.z = (Math.sin(now * 2.3) * 0.03 + input.x * -0.16) * (1 - upright) + rock * 0.35;
      [-1, 1].forEach((side, i) => {
        const flutter = (Math.sin(now * 23 + i * 2) * (0.03 + 0.03 * dive) + Math.sin(now * 3.1 + i * 2.7) * 0.05) * (1 - upright) + rock * (i ? 0.8 : -0.8);
        const flail = tumble ? Math.sin(now * 17 + i * 2.4) * 0.9 : 0;
        arms[i].rotation.set(mix(0.30, 0.1, upright) + flutter + flail, mix(-side * (1.36 + swept * 0.95 - input.x * side * 0.55), -side * (0.35 + squat * 1.5), upright), 0);
        fores[i].rotation.set(0.16 + flutter + flail * 0.6, side * mix(1.05 * reach - swept * 0.45, 0.2, upright), 0);
        legs[i].rotation.set(-0.12 * (1 - upright) + flutter * 0.6 - flail * 0.7 + squat * 1.1, Math.PI + side * mix(0.40 - swept * 0.24, 0.1, upright) + input.x * 0.18 * (1 - upright), 0);
        shins[i].rotation.set(mix(0.85 - swept * 0.45, 0.15, upright) + flutter + input.z * 0.25 + flail * 0.5 + squat * 1.5, -side * mix(0.2, 0, upright), 0);
      });
    },
    /** On their feet. Angles swing forward when positive. */
    stand(s: Stance, nod = 0, now = 0) {
      wind.value = now; air.value = 0.35;
      neck.rotation.set(nod, 0, 0);
      torso.rotation.z = 0;
      [-1, 1].forEach((side, i) => {
        arms[i].rotation.set(s.arms[i], -side * (Math.PI - s.spread), 0);
        fores[i].rotation.set(-s.elbows, 0, 0);
        legs[i].rotation.set(s.legs[i], Math.PI + side * 0.06, 0);
        shins[i].rotation.set(s.knees[i], 0, 0);
      });
    },
  };
}
