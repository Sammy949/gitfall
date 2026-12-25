import * as THREE from "three";
import { type buildDiver, buildPack } from "./diver";
import type { buildPlane } from "./plane";

const { lerp, clamp } = THREE.MathUtils;
const span = (t: number, a: number, b: number) => { const v = clamp((t - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };

/** Where the scene can wait if the year isn't ready: parachute on, light still red. */
export const HOLD = 6.6;
export const LEAP = 8.5;
export const SIDE_EYE = new THREE.Vector3(1.5, 0.9, 11.5);
export const SIDE_LOOK = new THREE.Vector3(0, -0.1, -2);

export class Intro {
  private spare = buildPack();
  readonly eye = new THREE.Vector3();
  readonly look = new THREE.Vector3();

  constructor(scene: THREE.Scene, private plane: ReturnType<typeof buildPlane>, private diver: ReturnType<typeof buildDiver>) {
    this.spare.scale.setScalar(1.15);
    scene.add(this.spare);
  }
  hide() { this.spare.visible = false; this.diver.pack.visible = true; }

  /**
   * The friend from a "Fall with me" link: already wearing their parachute on the door side, they run and leap
   * first, then drop away, and you follow. Places their tag over their head; says whether it shows.
   */
  friend(f: ReturnType<typeof buildDiver>, t: number, now: number, tag: THREE.Object3D) {
    const bob = Math.sin(now * 1.7) * 0.07;
    const run = clamp((t - 7.0) / (7.45 - 7.0), 0, 1), leap = clamp((t - 7.45) / 0.35, 0, 1), drop = Math.max(0, t - 7.8); // off on the green light
    const stride = run > 0 && leap === 0 ? Math.sin(run * Math.PI * 4.4) : 0;
    const onRamp = clamp((run - 0.55) / 0.45, 0, 1);
    const g = f.group;
    g.visible = t > 2.6;
    g.position.set(lerp(0.5, 0, run), -0.02 - onRamp * 0.3 + Math.abs(stride) * 0.1 + Math.sin(leap * Math.PI * 0.62) * (leap > 0 ? 1 : 0) + bob * (1 - leap) - drop * drop * 10, lerp(-4.9, -0.7, run * (0.35 + 0.65 * run)) + leap * 0.7 + drop * 4);
    g.rotation.set(Math.PI / 2 - run * (1 - leap) * 0.25 - leap * 0.7 - drop * 1.2, Math.PI, 0);
    f.pack.visible = true;
    f.stand({
      arms: [stride * 1.1 + leap * 2.6, -stride * 1.1 + leap * 2.6],
      spread: 0.2 + leap * 0.7, elbows: 0.25 + run * (1 - leap) * 1.1,
      legs: [-stride + leap * 0.5, stride - leap * 0.6],
      knees: [Math.max(0, stride) * 1.3 + leap * 0.9, Math.max(0, -stride) * 1.3 + leap * 0.4],
    }, -leap * 0.3, now);
    tag.position.copy(g.position).add(new THREE.Vector3(0, 1.25, 0));
    return g.visible && drop < 0.25;
  }

  /** Pose everything at a moment. now only drives small idle motion. */
  at(t: number, now: number, tall: boolean) {
    const { plane, diver, spare } = this;
    // Over your head and into frame.
    const arrive = 1 - (1 - clamp(t / 2.5, 0, 1)) ** 3;
    const bob = Math.sin(now * 1.7) * 0.07;
    plane.group.visible = true;
    plane.group.position.set(lerp(7, 0, arrive), lerp(9, 0, arrive) + bob, lerp(46, 0, arrive));
    plane.group.rotation.set(lerp(-0.1, 0, arrive), 0, lerp(-0.42, 0, span(t, 0.7, 2.6)) + Math.sin(now * 1.1) * 0.008);
    plane.spin(now);
    plane.open(span(t, 2.7, 4.0));
    plane.light(t > 7.0);

    // Turn to the bench, lift the parachute, swing it on, face the door, go.
    const turn = span(t, 4.0, 4.35), back = span(t, 5.7, 6.2);
    const reach = span(t, 4.2, 4.6) * (1 - span(t, 5.3, 5.8));
    const bend = span(t, 4.25, 4.6) * (1 - span(t, 4.7, 5.05));
    const run = clamp((t - 7.25) / (8.1 - 7.25), 0, 1), leap = clamp((t - 8.1) / (LEAP - 8.1), 0, 1);
    const g = diver.group;
    g.visible = t > 2.6; // behind the door until it opens
    const stride = run > 0 && leap === 0 ? Math.sin(run * Math.PI * 4.4) : 0;
    const onRamp = clamp((run - 0.55) / 0.45, 0, 1);
    g.position.set(lerp(-0.55, 0, run), -0.02 - bend * 0.12 - onRamp * 0.3 + Math.abs(stride) * 0.1 + Math.sin(leap * Math.PI * 0.62) * 1.0 * (leap > 0 ? 1 : 0) + bob * (1 - leap), lerp(-6.2, -0.7, run * (0.35 + 0.65 * run)) + leap * 0.7);
    if (leap === 1) g.position.y = 0;
    g.rotation.set(Math.PI / 2 - bend * 0.55 - run * (1 - leap) * 0.25 - leap * 0.7, Math.PI - (turn - back) * 1.45, 0);
    const wave = span(t, 6.25, 6.4) * (1 - span(t, 6.75, 6.95));
    diver.stand({
      arms: [lerp(reach * 1.5, 2.9, wave) + stride * 1.1 + leap * 2.6, reach * 1.5 - stride * 1.1 + leap * 2.6],
      spread: 0.2 + leap * 0.7, elbows: 0.25 + run * (1 - leap) * 1.1 + reach * 0.2,
      legs: [bend * 0.7 - stride + leap * 0.5, bend * 0.7 + stride - leap * 0.6],
      knees: [bend * 0.9 + Math.max(0, stride) * 1.3 + leap * 0.9, bend * 0.9 + Math.max(0, -stride) * 1.3 + leap * 0.4],
    }, bend * 0.5 + reach * 0.45 - leap * 0.3, now);

    // The parachute: on the bench, in his hands, then on his back.
    const lift = span(t, 4.6, 5.1), on = span(t, 5.2, 5.75);
    diver.pack.visible = on === 1;
    spare.visible = on < 1 && t > 2.6;
    if (on < 1) {
      g.updateMatrixWorld();
      const bench = new THREE.Vector3(-1.42, -1.1, -6.05).add(plane.group.position);
      const hands = g.localToWorld(new THREE.Vector3(0, -0.72, -0.2));
      const worn = g.localToWorld(new THREE.Vector3(0, 0.27, 0.02));
      const over = g.localToWorld(new THREE.Vector3(0.75, -0.1, -0.35)); // round one shoulder
      const carried = bench.lerp(hands, lift);
      spare.position.copy(on < 0.5 ? carried.lerp(over, on * 2) : over.lerp(worn, on * 2 - 1));
      const flat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.4, 0)).premultiply(new THREE.Quaternion().setFromEuler(plane.group.rotation));
      spare.quaternion.copy(flat).slerp(g.quaternion, Math.max(lift * 0.6, on));
    }

    // Watch the plane pass, settle behind it, lean in for the parachute, pull back for the jump.
    const settle = span(t, 0.3, 2.7), close = span(t, 3.4, 4.7) * (1 - span(t, 6.9, 8.0)), out = span(t, 6.9, 8.2);
    const wide = tall ? 1.75 : 1;
    this.eye.set(lerp(2.6, 1.0, settle), lerp(-1.5, 0.7, settle), 14.5 * wide);
    this.eye.lerp(new THREE.Vector3(0.75, 0.15, 1.6 * wide + (tall ? 1.4 : 0)), close);
    this.eye.lerp(new THREE.Vector3(SIDE_EYE.x, SIDE_EYE.y, SIDE_EYE.z * wide), out);
    this.look.set(0, lerp(4.5, 0.3, settle), lerp(4, -4, settle));
    this.look.lerp(new THREE.Vector3(-0.45, -0.25, -6), close).lerp(SIDE_LOOK, out);
  }
}
