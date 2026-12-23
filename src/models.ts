import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

/** Everything made in Blender (see art/). Loaded once, shared by whoever needs it. */
export const models = {} as { plane: THREE.Group; diver: THREE.Group; props: THREE.Group; clouds: THREE.Texture; land: THREE.Texture };

export async function loadModels() {
  const gltf = new GLTFLoader();
  const scene = (name: string) => gltf.loadAsync(`/art/${name}.glb`).then((g) => g.scene);
  const picture = (name: string) => new THREE.TextureLoader().loadAsync(`/art/${name}.webp`);
  const [plane, diver, props, clouds, land] = await Promise.all([scene("plane"), scene("diver"), scene("props"), picture("clouds"), picture("land")]);
  land.wrapS = land.wrapT = THREE.MirroredRepeatWrapping; // mirrored, so rivers and lanes meet at the edges
  land.anisotropy = 8;
  Object.assign(models, { plane, diver, props, clouds, land });
}

/** A fresh copy of a named part, with materials safe to recolour. */
export function part(from: THREE.Group, name: string): THREE.Object3D {
  const found = from.getObjectByName(name);
  if (!found) throw new Error(`No ${name} in the model`);
  const copy = found.clone(true);
  copy.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = o.receiveShadow = true; } });
  return copy;
}

/** Geometry of a part per material, moved by a matrix into the frame that wants it. */
export function pieces(from: THREE.Group, name: string, into: THREE.Matrix4): { geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial }[] {
  from.updateMatrixWorld(true);
  const out: { geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial }[] = [];
  from.getObjectByName(name)!.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const m = o instanceof THREE.SkinnedMesh ? into : into.clone().multiply(o.matrixWorld);
    out.push({ geometry: (o.geometry as THREE.BufferGeometry).clone().applyMatrix4(m), material: o.material as THREE.MeshStandardMaterial });
  });
  return out;
}
