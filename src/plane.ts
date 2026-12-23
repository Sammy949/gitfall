import * as THREE from "three";
import { models, part } from "./models";

/** The jump plane, nose towards -z, with a back door that drops into a ramp. */
export function buildPlane() {
  const group = new THREE.Group();
  const body = new THREE.Group();
  body.position.z = -6.6; // puts the ramp's hinge at z = -3.3
  const ramp = part(models.plane, "ramp"), props = [part(models.plane, "prop_l"), part(models.plane, "prop_r")];
  body.add(part(models.plane, "shell"), ramp, ...props);
  group.add(body);

  const canvas = document.createElement("canvas");
  canvas.width = 1024; canvas.height = 512;
  const map = new THREE.CanvasTexture(canvas);
  map.anisotropy = 8; map.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.5, 1.75), new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 }));
  sign.position.set(0, 1.95, 0.078);
  sign.receiveShadow = true;
  ramp.add(sign);

  const lamp = new THREE.MeshBasicMaterial({ color: 0xde331c, toneMapped: false });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.1, 20, 14), lamp);
  bulb.position.set(1.62, 0.95, -3.62);
  const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.12, 24).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x1b2022, roughness: 0.6 }));
  housing.position.set(1.62, 0.95, -3.7);
  const shine = new THREE.PointLight(0xde331c, 3, 3.5, 1.8); shine.position.set(1.4, 0.9, -3.4);
  const glow = new THREE.PointLight(0xffcf8a, 26, 14, 1.7); glow.position.set(0, 1.05, -5.6);
  const deep = new THREE.PointLight(0xffcf8a, 18, 12, 1.7); deep.position.set(0, 1.05, -9.2);
  group.add(bulb, housing, shine, glow, deep);

  return {
    group,
    spin(now: number) { props.forEach((p, i) => (p.rotation.z = now * 41 * (i ? 1 : -1))); },
    /** 0 shut, 1 down. */
    open(t: number) { ramp.rotation.x = t * 1.66; },
    light(go: boolean) { lamp.color.set(go ? "#4df083" : "#ff3a1f"); shine.color.set(go ? "#4df083" : "#ff3a1f"); },
    name(text: string) {
      const c = canvas.getContext("2d")!;
      c.clearRect(0, 0, 1024, 512);
      c.fillStyle = "#17573a"; c.textAlign = "center"; c.textBaseline = "alphabetic";
      let size = 330;
      do { c.font = `${size}px GitFall, sans-serif`; size -= 8; } while (c.measureText(text).width > 960 && size > 60);
      const box = c.measureText(text);
      c.fillText(text, 512, 256 + (box.actualBoundingBoxAscent - box.actualBoundingBoxDescent) / 2);
      map.needsUpdate = true;
    },
  };
}
