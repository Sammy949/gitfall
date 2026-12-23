import * as THREE from "three";
import { buildDiver } from "./diver";
import { CATCH, type Course, type Diver, aheadBy, blockAt, otherAt } from "./fall";

/** The other skydivers, the ring that shows how near you must get, and what is left of a block a spare chute took. */
export class Others {
  readonly group = new THREE.Group();
  private person = buildDiver({ suit: 0x2a66d8, panel: 0x16264a });
  private ring = new THREE.Mesh(new THREE.TorusGeometry(CATCH, 0.13, 8, 48).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffc21f, transparent: true, toneMapped: false, fog: false }));
  private chips = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x23894c, roughness: 0.6 }), 18);
  private when = new Map<number, number>();

  constructor(private chute: THREE.Group, private saver: THREE.Group) {
    this.chips.frustumCulled = false;
    this.group.add(this.person.group, this.ring, this.chips, chute, saver);
    this.hide();
  }
  hide() { for (const o of this.group.children) o.visible = false; }

  render(d: Diver, course: Course, now: number) {
    this.hide();
    if (d.state === "safe") return;
    if (!d.stolen.length) this.when.clear();
    course.others.forEach((o, i) => {
      const ahead = aheadBy(o, d.time);
      if (ahead > 130 || ahead < -45) return;
      const at = otherAt(o, d.time), soon = otherAt(o, d.time + 0.2);
      const g = this.person.group;
      const taken = d.stolen.includes(i);
      if (taken && !this.when.has(i)) this.when.set(i, d.time);
      // Robbed: their own parachute opens and they are gone, up and out of your way.
      const gone = taken ? d.time - this.when.get(i)! : 0;
      if (gone > 1.6) return;
      const out = Math.sign(at.x || 1) * gone * 16;
      g.visible = true;
      g.position.set(at.x + out, -d.depth - ahead + gone * gone * 34, at.z - gone * 10);
      const upright = Math.min(1, gone * 4);
      g.rotation.set((upright * Math.PI) / 2, 0, (at.x - soon.x) * 0.16 * (1 - upright));
      this.person.fly(now + 3, upright, 0, { x: 0, z: 0 });
      this.person.pack.visible = !taken;
      this.ring.visible = !taken;
      this.ring.position.copy(g.position);
      this.ring.material.opacity = THREE.MathUtils.smoothstep(130 - ahead, 0, 25) * THREE.MathUtils.smoothstep(ahead, -14, -5);
      if (taken) {
        this.chute.visible = true;
        this.chute.position.copy(g.position).y += 1.2;
        this.chute.scale.setScalar(0.2 + 0.6 * Math.min(1, gone * 3.5));
      }
    });

    // The spare snaps open, the block bursts, the chute is torn away.
    const since = d.time - (d.grace - 0.7), block = d.broken[d.broken.length - 1];
    if (!block || since > 1.3) return;
    this.saver.visible = true;
    this.saver.position.set(d.x - since * since * 16, -d.depth + 0.8 + since * since * 20, d.z - since * since * 12);
    this.saver.scale.setScalar(0.42 * Math.min(1, since * 9));
    this.saver.rotation.z = since * 0.9;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), at = blockAt(block, d.grace - 0.7);
    this.chips.visible = true;
    for (let i = 0; i < 18; i++) {
      const a = i * 2.4, far = block.half * (0.3 + (i % 5) * 0.16) + since * (13 + (i % 4) * 5), size = block.half * (0.34 + (i % 3) * 0.1) * Math.max(0, 1 - since / 1.3);
      q.setFromEuler(new THREE.Euler(i + since * 5, i * 2 + since * 4, 0));
      m.compose(new THREE.Vector3(at.x + Math.cos(a) * far, -block.depth - block.tall * ((i % 6) / 3) - since * 30, at.z + Math.sin(a) * far), q, new THREE.Vector3(size, size, size));
      this.chips.setMatrixAt(i, m);
    }
    this.chips.instanceMatrix.needsUpdate = true;
  }
}
