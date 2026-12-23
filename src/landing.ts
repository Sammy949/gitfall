import * as THREE from "three";

/** Seconds from the parachute opening to boots on the grass. */
export const TOUCH = 3.8;
const JERK = 0.32, GATHER = 1.0, FLARE = 3.35; // caught by the chute, up to speed again, pulling up
const CAUGHT = 12, SOFT = 7;

const ramp = (from: number, to: number, long: number, t: number): [number, number] => {
  const u = Math.max(0, Math.min(1, t / long));
  return [from + (to - from) * u * u * (3 - 2 * u), long * (from * u + (to - from) * (u ** 3 - u ** 4 / 2))];
};

/** Where you are t seconds after the chute opens, falling at `entry`, with `drop` left to the grass. Lands on time whatever the frame rate. */
export function descend(t: number, entry: number, drop: number) {
  const mean = (JERK * (entry + CAUGHT)) / 2 + ((GATHER - JERK) * CAUGHT) / 2 + ((TOUCH - FLARE) * SOFT) / 2;
  const rush = (drop - mean) / ((GATHER - JERK) / 2 + (FLARE - GATHER) + (TOUCH - FLARE) / 2);
  const a = ramp(entry, CAUGHT, JERK, t), b = ramp(CAUGHT, rush, GATHER - JERK, t - JERK), c = ramp(rush, SOFT, TOUCH - FLARE, t - FLARE);
  const fallen = a[1] + b[1] + rush * Math.max(0, Math.min(FLARE, t) - GATHER) + c[1];
  if (t >= TOUCH) return { fallen: drop, speed: 0 };
  return { fallen, speed: t < JERK ? a[0] : t < GATHER ? b[0] : t < FLARE ? rush : c[0] };
}

type Make = (o: THREE.ShaderMaterialParameters) => THREE.ShaderMaterial;

/** Grass, clods and dust thrown out by the touchdown. */
export function buildBurst(make: Make) {
  const group = new THREE.Group();
  const land = { value: 0 };
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const add = (base: THREE.BufferGeometry, count: number, o: THREE.ShaderMaterialParameters) => {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = base.index;
    geometry.setAttribute("position", base.getAttribute("position"));
    geometry.setAttribute("fling", new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: count * 4 }, rand)), 4));
    geometry.instanceCount = count;
    const material = make(o);
    material.uniforms = { ...material.uniforms, uLand: land };
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    group.add(mesh);
  };
  const blade = new THREE.BufferGeometry();
  blade.setAttribute("position", new THREE.Float32BufferAttribute([-0.07, -0.26, 0, 0.07, -0.26, 0, 0.02, 0.32, 0.05], 3));
  add(blade, 190, {
    side: THREE.DoubleSide,
    vertexShader: `attribute vec4 fling; uniform float uLand; varying vec3 vC; varying vec3 vW;
      void main(){
        float a=fling.x*6.2832, out_=1.5+fling.y*6.5, up=4.+fling.z*8.5, t=uLand;
        float y=max(.05,up*t-9.5*t*t), life=min(t,(up/9.5));
        vec3 at=vec3(cos(a)*(.4+out_*life),y,sin(a)*(.4+out_*life));
        float s=t*(6.+fling.w*12.)*step(.06,y)+fling.w*6.; vec3 p=position*(.8+fling.w*1.3);
        p.xy=mat2(cos(s),sin(s),-sin(s),cos(s))*p.xy; p.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*p.xz;
        vec4 w=modelMatrix*vec4(at+p*(1.-smoothstep(1.5,2.1,t)),1.);
        vC=fling.w<.22?vec3(.36,.25,.14):mix(vec3(.13,.36,.08),vec3(.72,.86,.30),fling.z); vW=w.xyz;
        gl_Position=projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader: `varying vec3 vC; varying vec3 vW; void main(){ gl_FragColor=vec4(grade(vC),1.); }`,
  });
  add(new THREE.PlaneGeometry(2, 2), 30, {
    transparent: true, depthWrite: false,
    vertexShader: `attribute vec4 fling; uniform float uLand; varying vec2 vQ; varying float vA; varying float vS;
      void main(){
        float a=fling.x*6.2832, go=1.-exp(-uLand*3.2), r=.6+go*(3.+fling.y*4.);
        vec4 v=viewMatrix*modelMatrix*vec4(cos(a)*r,.35+go*(.5+fling.z*1.1),sin(a)*r,1.);
        v.xy+=position.xy*(.5+go*(1.1+fling.w)); vQ=position.xy; vS=fling.w*40.;
        vA=smoothstep(0.,.05,uLand)*(1.-smoothstep(.3,1.5+fling.y*.4,uLand));
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader: `varying vec2 vQ; varying float vA; varying float vS;
      void main(){ float n=noise(vQ*2.1+vS)*.65+noise(vQ*5.+vS)*.35; float a=smoothstep(1.,.25,length(vQ)+(n-.5)*.9)*vA*.46; if(a<.01) discard;
        gl_FragColor=vec4(grade(mix(vec3(.72,.66,.44),vec3(.93,.89,.70),n+vQ.y*.25)),a); }`,
  });
  group.visible = false;
  return {
    group,
    /** landed: seconds since touchdown. */
    at(landed: number, x: number, y: number, z: number) {
      group.visible = landed >= 0 && landed < 2.2;
      land.value = Math.max(0, landed);
      group.position.set(x, y, z);
    },
  };
}
