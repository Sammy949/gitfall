import * as THREE from "three";
import type { Course } from "./fall";
import { models, part, pieces } from "./models";

/** The things that make it a place: balloons and birds beside the drop, and a farm to land at. */
export function buildLife(course: Course, ground: number, time: { value: number }) {
  const group = new THREE.Group();
  let salt = 77;
  const rand = () => (salt = (salt * 16807) % 2147483647) / 2147483647;
  const keep = (o: THREE.Object3D) => { o.traverse((c) => { c.userData.shared = true; }); return o; }; // belongs to the model, not this year

  const balloons = Array.from({ length: 7 }, (_, i) => {
    const b = keep(part(models.props, `balloon${i % 2}`));
    b.traverse((o) => { o.castShadow = o.receiveShadow = false; });
    const a = i * 2.4 + 0.9, far = 62 + rand() * 60, size = 1.15 + rand() * 0.6;
    const home = new THREE.Vector3(Math.cos(a) * far, -course.length * (0.06 + i * 0.145), Math.sin(a) * far * 0.8 - 8);
    b.scale.setScalar(size); b.rotation.y = rand() * 6;
    group.add(b);
    return { b, home };
  });

  // Birds: one small mesh, wings beat in the shader.
  const bird = new THREE.InstancedBufferGeometry();
  bird.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, -0.55, -0.16, 0, 0.1, 0.16, 0, 0.1, -0.14, 0, 0, 0.14, 0, 0, 0, 0, 0.62, -0.1, 0, -0.2, -0.1, 0, 0.18, -1.25, 0, 0.16, 0.1, 0, -0.2, 1.25, 0, 0.16, 0.1, 0, 0.18], 3));
  bird.setIndex([0, 1, 2, 3, 5, 4, 6, 8, 7, 9, 11, 10]);
  const flocks = 11, each = 11, seeds: number[] = [];
  for (let f = 0; f < flocks; f++) for (let i = 0; i < each; i++) {
    const row = Math.ceil(i / 2) * (i % 2 ? 1 : -1);
    seeds.push(row * 2.6 + rand(), -course.length * (0.05 + f * 0.088) + rand() * 3, Math.abs(row) * 2.2 + rand(), f);
  }
  bird.setAttribute("seat", new THREE.InstancedBufferAttribute(new Float32Array(seeds), 4));
  bird.instanceCount = flocks * each;
  const birds = new THREE.Mesh(bird, new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { uTime: time },
    vertexShader: `uniform float uTime; attribute vec4 seat; varying float vLit; varying float vFar;
      void main(){
        float f=seat.w, a=f*2.1+uTime*.10*(mod(f,2.)*2.-1.), turn=mod(f,2.)*2.-1.;
        vec3 p=position*1.5; float beat=sin(uTime*7.+seat.x*1.7+f); p.y+=abs(position.x)*beat*.75; vLit=.82+.18*beat*sign(position.x);
        p+=seat.xyz*vec3(1.,0.,1.)+vec3(0.,sin(uTime+seat.x)*.6,0.);
        float h=a+(turn>0.?3.1416:0.); // face along the circle
        p.xz=vec2(p.x*cos(h)+p.z*sin(h),-p.x*sin(h)+p.z*cos(h));
        vec3 c=vec3(cos(a),0.,-sin(a))*(40.+mod(f,4.)*7.); c.y=seat.y;
        vec4 v=viewMatrix*vec4(p+c,1.); vFar=length(v.xyz); gl_Position=projectionMatrix*v;
      }`,
    fragmentShader: `varying float vLit; varying float vFar; void main(){ gl_FragColor=vec4(mix(vec3(.97,.96,.92)*vLit,vec3(.52,.74,.84),smoothstep(120.,420.,vFar)),1.); }`,
  }));
  birds.frustumCulled = false;
  group.add(birds);

  // The farm.
  const farm = new THREE.Group();
  farm.position.y = ground;
  const place = (name: string, x: number, z: number, turn: number, size = 1) => {
    const o = keep(part(models.props, name)); o.position.set(x, 0, z); o.rotation.y = turn; o.scale.setScalar(size); farm.add(o);
    return o;
  };
  place("barn", -34, -64, 0.5);
  const sock = place("windsock", -13, -17, 0.4);
  for (const [x, z, a] of [[14, -30, 0.4], [18, -33, 1.2], [21, -28, 0.2], [-22, -36, 0.9], [27, -40, 0.5]]) place("bale", x, z, a, 1.15);
  // Trees stand in hedgerows round the meadow, thicker behind it.
  const spots: { kind: number; m: THREE.Matrix4 }[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < 230; i++) {
    const a = rand() * 6.283, row = i % 3, far = row === 0 ? 47 + rand() * 7 : 130 + rand() * 240;
    const x = Math.cos(a) * far, z = Math.sin(a) * far;
    if (Math.hypot(x + 31, z + 61) < 17 || (z < 0 && x > z * 0.62 - 2 && x < z * 0.3 + 6) || (z > 0 && far < 62) || (row && z > -200 && z < 115)) continue; // clear of the barn, the camera and your graph
    const line = row === 1 ? Math.round(z / 40) * 40 + rand() * 3 : z;
    const s = 0.75 + rand() * 0.7;
    spots.push({ kind: Math.floor(rand() * 2.5), m: new THREE.Matrix4().compose(new THREE.Vector3(x, 0, line), new THREE.Quaternion().setFromAxisAngle(up, rand() * 6), new THREE.Vector3(s, s * (0.9 + rand() * 0.3), s)) });
  }
  for (let kind = 0; kind < 3; kind++) {
    const mine = spots.filter((s) => s.kind === kind);
    const node = models.props.getObjectByName(`tree${kind}`)!;
    node.updateMatrixWorld(true);
    for (const { geometry, material } of pieces(models.props, `tree${kind}`, node.matrixWorld.clone().invert())) {
      material.fog = false; // seen from high up, fog turns leaves blue
      const mesh = new THREE.InstancedMesh(geometry, material, mine.length);
      mine.forEach((s, i) => mesh.setMatrixAt(i, s.m));
      mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
      farm.add(mesh);
    }
  }
  const shadows = new THREE.Mesh(new THREE.PlaneGeometry(260, 260).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.42, color: 0x0c2410, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }));
  shadows.position.y = 0.06; shadows.receiveShadow = true;
  farm.add(shadows);

  // Grass you can touch.
  const blades = 15000, blade = new THREE.InstancedBufferGeometry();
  blade.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, -0.32, 0.55, 0, 0.32, 0.55, 0, 0, 1, 0], 3));
  blade.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4]);
  const roots = new Float32Array(blades * 4);
  for (let i = 0; i < blades; i++) {
    const a = rand() * 6.283, far = Math.sqrt(rand()) * 41;
    roots.set([Math.cos(a) * far, Math.sin(a) * far, rand() * 6.283, 0.24 + rand() * 0.42 + (far > 36 ? 0.4 : 0)], i * 4);
  }
  blade.setAttribute("root", new THREE.InstancedBufferAttribute(roots, 4));
  blade.instanceCount = blades;
  const grass = new THREE.Mesh(blade, new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { uTime: time },
    vertexShader: `uniform float uTime; attribute vec4 root; varying float vUp; varying float vTone;
      void main(){
        float r=length(root.xy), chalk=max(smoothstep(.7,.4,abs(r-9.)),smoothstep(1.8,1.5,r));
        vec3 p=vec3(position.x*.085,position.y*root.w*(1.-chalk*.75),0.); float s=sin(root.z),c=cos(root.z);
        float sway=(sin(uTime*2.1+root.x*.35+root.y*.22)*.5+.5)*.34+sin(uTime*5.3+root.x*2.)*.06;
        p=vec3(p.x*c,p.y,p.x*s); p.x+=position.y*position.y*sway*root.w; p.xz+=vec2(cos(root.z*3.),sin(root.z*3.))*position.y*position.y*root.w*.3;
        vUp=position.y; vTone=fract(root.z*7.)*.25+step(.5,fract(r/6.))*.14-chalk; 
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p+vec3(root.x,0.,root.y),1.);
      }`,
    fragmentShader: `varying float vUp; varying float vTone;
      void main(){ vec3 c=mix(vec3(.20,.38,.10),vec3(.62,.78,.27),vUp)*(.86+max(vTone,0.)); c=mix(c,vec3(.97,.96,.88),step(vTone,-.4)*.9); gl_FragColor=vec4(c,1.); }`,
  }));
  grass.frustumCulled = false;
  farm.add(grass);
  group.add(farm);

  return {
    group,
    update(now: number, y: number) {
      farm.visible = y - ground < 700;
      grass.visible = y - ground < 90;
      for (const [i, { b, home }] of balloons.entries()) {
        b.visible = Math.abs(home.y - y) < 620;
        b.position.set(home.x + Math.sin(now * 0.11 + i) * 6, home.y + Math.sin(now * 0.3 + i * 2) * 2.5, home.z);
      }
      sock.rotation.y = 0.4 + Math.sin(now * 1.3) * 0.16;
    },
  };
}
