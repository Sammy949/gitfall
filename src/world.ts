import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { buildDiver } from "./diver";
import { Intro, SIDE_EYE, SIDE_LOOK } from "./intro";
import { buildBurst, TOUCH } from "./landing";
import { buildLife } from "./life";
import { models, part } from "./models";
import { buildPlane } from "./plane";
import { Others } from "./others";
import { BODY, type Block, blockAt, CALM, type Course, type Diver, EDGE_X, EDGE_Z, FAST, GAP, LEAD, stormAt } from "./fall";
import type { Year } from "./year";

const SUN = new THREE.Vector3(-0.58, 0.66, 0.48).normalize();
export const GREENS = ["#a6dc6b", "#4fb556", "#23894c", "#12603f"];
export const levelOf = (count: number, max: number) => Math.min(3, Math.floor((Math.log1p(count) / Math.log1p(max)) * 3.999));

const COMMON = /* glsl */ `
uniform float uTime; uniform vec3 uSun; uniform vec3 uMe; uniform float uFall; uniform float uOpen; uniform float uRush; uniform float uStorm;
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
vec3 skyColor(vec3 d){
  vec3 low=vec3(.98,.90,.74), mid=vec3(.47,.74,.88), top=vec3(.07,.31,.62), under=vec3(.43,.68,.80);
  vec3 c=mix(low,mid,smoothstep(.0,.22,d.y)); c=mix(c,top,smoothstep(.12,.85,d.y));
  c=mix(c,under,smoothstep(.0,-.40,d.y));
  c=mix(c,mix(vec3(.13,.19,.25),vec3(.34,.42,.46),smoothstep(.5,-.1,abs(d.y))),uStorm*.86);
  float s=max(dot(d,uSun),0.)*(1.-uStorm*.2);
  return c+vec3(1.,.82,.50)*(pow(s,14.)*.22+pow(s,180.)*.6)+vec3(1.)*smoothstep(.9994,.9997,s);
}
vec3 haze(vec3 c, vec3 world, float reach, float most){
  vec3 v=world-cameraPosition; float l=length(v);
  return mix(c, skyColor(v/l), min(most,1.-exp(-pow(l/reach,1.7))));
}
`;
const GRADE = "vec3 grade(vec3 c){ return c+(hash(gl_FragCoord.xy)-.5)*.012; }\n";

export class World {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(62, 1, 0.3, 22000);
  renderer: THREE.WebGLRenderer;
  diver = buildDiver();
  /** A friend's fall, replayed beside you: see-through, and nothing can touch it. */
  private friend = buildDiver();
  private tag = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, toneMapped: false, fog: false }));
  private tagged = "";
  private uniforms = { uTime: { value: 0 }, uSun: { value: SUN }, uMe: { value: new THREE.Vector3() }, uFall: { value: 0 }, uMist: { value: 0 }, uOpen: { value: 0 }, uRush: { value: 0 }, uStorm: { value: 0 }, uShape: { value: new THREE.Vector2(1, 0) } };
  readonly plane = buildPlane();
  private intro: Intro;
  private chute = buildChute();
  private others = new Others(buildChute(), buildChute());
  private now?: Course;
  private slots = new Map<Block, { mesh: THREE.InstancedMesh; i: number }>();
  private hidden: Block[] = [];
  private dome: THREE.Mesh;
  private sun: THREE.DirectionalLight;
  private life!: ReturnType<typeof buildLife>;
  private streaks: THREE.Mesh;
  private course = new THREE.Group();
  private weeks: { mesh: THREE.Object3D; y: number }[] = [];
  private eye = new THREE.Vector3();
  private look = new THREE.Vector3();
  private snap = true;
  private kick = new THREE.Vector3();
  private push = new THREE.Vector3();
  private bank = 0;
  private wisps: THREE.Mesh;
  private rubble: THREE.Mesh;
  private burst: ReturnType<typeof buildBurst>;
  scale = 1;
  private slow = 0;
  private ground = 0;
  reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    // The hand-written shaders draw screen colours directly; the Blender models go through proper light and tone.
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(8000, 32, 24), this.material({
      side: THREE.BackSide, depthWrite: false,
      vertexShader: `varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position.z=gl_Position.w*.999999; }`,
      fragmentShader: `varying vec3 vD; void main(){ gl_FragColor=vec4(grade(skyColor(normalize(vD))),1.); }`,
    }));
    this.dome.renderOrder = 1; // after everything solid, so only the visible sky is drawn
    this.streaks = this.buildStreaks();
    this.wisps = this.buildWisps();
    this.rubble = this.buildRubble();
    this.burst = buildBurst((o) => this.material(o));
    const sun = (this.sun = new THREE.DirectionalLight(0xffedcc, 4.4));
    sun.castShadow = true;
    sun.shadow.mapSize.set(1536, 1536);
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
    this.scene.fog = new THREE.FogExp2(0x7fb6d2, 0.0013);
    this.scene.add(this.dome, this.streaks, this.wisps, this.rubble, this.burst.group, this.diver.group, this.plane.group, this.chute, this.course, this.others.group, this.friend.group, this.tag, this.buildMist(), sun, sun.target, new THREE.HemisphereLight(0x9ccdf2, 0xc7a765, 1.25));
    this.reflectSky();
    this.intro = new Intro(this.scene, this.plane, this.diver);
    this.intro.hide();
    addEventListener("resize", () => this.resize());
    this.resize();
  }

  /** Glass, steel and nylon reflect the same sky you see. */
  private reflectSky() {
    const room = new THREE.Scene();
    room.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 24), this.material({
      side: THREE.BackSide,
      vertexShader: `varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `varying vec3 vD; void main(){ vec3 d=normalize(vD); vec3 c=skyColor(d); c=mix(c,vec3(.62,.55,.34),smoothstep(-.35,-.8,d.y)); gl_FragColor=vec4(pow(c,vec3(2.2)),1.); }`,
    })));
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(room, 0.02).texture;
    this.scene.environmentIntensity = 0.55;
    pmrem.dispose();
  }

  /** Shadows are sharp because they only cover what matters: size metres around a point. */
  private shade(x: number, y: number, z: number, size: number) {
    const c = this.sun.shadow.camera;
    if (c.right !== size) { c.left = c.bottom = -size; c.right = c.top = size; c.near = 1; c.far = size * 6; c.updateProjectionMatrix(); }
    this.sun.target.position.set(x, y, z);
    this.sun.position.set(x, y, z).addScaledVector(SUN, size * 3);
  }

  private material(o: THREE.ShaderMaterialParameters) {
    return new THREE.ShaderMaterial({ ...o, uniforms: this.uniforms, vertexShader: COMMON + o.vertexShader, fragmentShader: COMMON + GRADE + o.fragmentShader });
  }

  resize() {
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75) * this.scale);
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.camera.aspect = innerWidth / innerHeight;
    this.uniforms.uShape.value.set(this.camera.aspect, this.reduced ? 1 : 0);
  }

  /** The white of the front page is the inside of a cloud. This is the cloud, tearing open. */
  private buildMist() {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material({
      transparent: true, depthTest: false, depthWrite: false,
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`,
      fragmentShader: `uniform float uMist; uniform vec2 uShape; varying vec2 vUv;
        float puffs(vec2 p){ return noise(p)*.55+noise(p*2.1+7.)*.28+noise(p*4.7+3.)*.12+noise(p*11.)*.05; }
        void main(){
          float gone=1.-uMist; vec2 q=(vUv-.5)*vec2(uShape.x,1.);
          float n=puffs(q*(3.4-gone*1.5)+vec2(4.,9.-gone*2.6)); // it rushes up as you drop out of it
          float k=mix(.08,1.75,gone), v=n+length(q-vec2(.08,.1))*.62;
          float a=smoothstep(k-.13,k+.13,v);
          vec3 white=vec3(.992,.992,.980), shade=vec3(.80,.89,.89);
          vec3 c=mix(shade,white,clamp(smoothstep(.25,1.,a)+uMist*uMist*.6,0.,1.));
          gl_FragColor=uShape.y>.5?vec4(white,uMist):vec4(c,a);
        }`,
    }));
    mesh.frustumCulled = false;
    mesh.renderOrder = 1000;
    this.mist = mesh;
    return mesh;
  }
  private mist!: THREE.Mesh;

  /** Wind rushing up past you. Here, lines mean falling. */
  private buildStreaks() {
    const count = 150;
    const geometry = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    geometry.index = quad.index;
    geometry.setAttribute("position", quad.getAttribute("position"));
    const seeds = new Float32Array(count * 3).map(() => Math.random());
    geometry.setAttribute("seed", new THREE.InstancedBufferAttribute(seeds, 3));
    geometry.instanceCount = count;
    const mesh = new THREE.Mesh(geometry, this.material({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `attribute vec3 seed; varying float vA;
        void main(){
          float a=seed.x*6.283, r=7.+seed.y*34.;
          float y=mod(seed.z*150.-uMe.y,150.)-110.;
          vec3 c=vec3(uMe.x+cos(a)*r, uMe.y+y, uMe.z+sin(a)*r);
          vec3 side=normalize(cross(vec3(0.,1.,0.),cameraPosition-c));
          vec3 p=c+side*position.x*(.05+.03*uRush)+vec3(0.,position.y*(5.+11.*uRush+6.*uStorm),0.);
          vA=smoothstep(-110.,-60.,y)*smoothstep(38.,10.,y)*(.34+.34*uRush+.2*uStorm);
          gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        }`,
      fragmentShader: `varying float vA; void main(){ gl_FragColor=vec4(1.,.99,.94,vA); }`,
    }));
    mesh.frustumCulled = false;
    return mesh;
  }

  /** Thin scraps of cloud that whip past just outside the drop, so there is always something close to fall past. */
  private buildWisps() {
    const count = 26, geometry = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(1, 1);
    geometry.index = quad.index;
    geometry.setAttribute("position", quad.getAttribute("position"));
    geometry.setAttribute("seed", new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, () => Math.random()), 4));
    geometry.instanceCount = count;
    const wisp = this.material({
      transparent: true, depthWrite: false,
      vertexShader: `attribute vec4 seed; varying vec2 vUv; varying float vA;
        void main(){
          float a=seed.x*6.283, r=26.+seed.y*30., y=mod(seed.z*300.-uMe.y,300.)-255., size=13.+seed.w*17.;
          vec3 c=vec3(cos(a)*r,uMe.y+y,sin(a)*r*.85);
          vec3 right=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]), up=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
          vec3 w=c+(right*position.x*1.3+up*position.y)*size;
          vUv=vec2((position.x+.5+floor(seed.w*3.99))/4.,(position.y+.5)*.5);
          vA=smoothstep(-255.,-150.,y)*smoothstep(4.,-14.,y)*(.30+.22*uRush);
          gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
        }`,
      fragmentShader: `uniform sampler2D uMap; varying vec2 vUv; varying float vA;
        void main(){ vec4 t=texture2D(uMap,vUv,2.5); gl_FragColor=vec4(t.rgb*(1.-uStorm*.5),t.a*vA); }`,
    });
    wisp.uniforms = { ...this.uniforms, uMap: { value: models.clouds } };
    const mesh = new THREE.Mesh(geometry, wisp);
    mesh.frustumCulled = false; mesh.renderOrder = 7;
    return mesh;
  }

  /** Loose blocks whirling round the storm. They circle outside anywhere you can steer, so they can never hit you. */
  private buildRubble() {
    const count = 170, geometry = new THREE.InstancedBufferGeometry(), box = new THREE.BoxGeometry(1, 1, 1);
    geometry.index = box.index;
    geometry.setAttribute("position", box.getAttribute("position"));
    geometry.setAttribute("normal", box.getAttribute("normal"));
    geometry.setAttribute("seed", new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, () => Math.random()), 4));
    const tint = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) new THREE.Color(GREENS[i % 4]).convertLinearToSRGB().toArray(tint, i * 3);
    geometry.setAttribute("tint", new THREE.InstancedBufferAttribute(tint, 3));
    geometry.instanceCount = count;
    const mesh = new THREE.Mesh(geometry, this.material({
      vertexShader: `attribute vec4 seed; attribute vec3 tint; varying vec3 vN; varying vec3 vC; varying vec3 vW;
        mat2 turn(float a){ float s=sin(a),c=cos(a); return mat2(c,-s,s,c); }
        void main(){
          float a=seed.x*6.283+uTime*(.9+seed.w*.7), r=${(Math.hypot(EDGE_X, EDGE_Z) + 7).toFixed(1)}+seed.y*30.+(1.-uStorm)*60., y=mod(seed.z*210.-uMe.y*.3,210.)-190.;
          vec3 p=position*(1.+seed.w*2.6)*uStorm, n=normal; float t=uTime*(1.+seed.y*3.)+seed.z*6.;
          p.xy*=turn(t); n.xy*=turn(t); p.yz*=turn(t*.7); n.yz*=turn(t*.7);
          vec3 w=p+vec3(cos(a)*r,uMe.y+y,sin(a)*r); vN=n; vC=tint; vW=w;
          gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
        }`,
      fragmentShader: `varying vec3 vN; varying vec3 vC; varying vec3 vW;
        void main(){ vec3 c=vC*(.5+.6*max(dot(normalize(vN),uSun),0.)); gl_FragColor=vec4(grade(haze(c,vW,420.,1.)),1.); }`,
    }));
    mesh.frustumCulled = false;
    return mesh;
  }

  setCourse(course: Course) {
    this.course.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || o.userData.shared) return;
      o.geometry.dispose();
      for (const map of [o.material.map, o.material.uniforms?.uGraph?.value, o.material.uniforms?.uAtlas?.value]) map?.dispose();
    });
    this.course.clear();
    this.weeks = [];
    this.now = course;
    this.slots.clear();
    this.hidden = [];
    this.ground = -course.ground;
    const { year } = course;

    // Every block carries its commit count on the face you are falling towards.
    const counts = [...new Set(course.blocks.map((b) => b.day.count))].slice(0, 256);
    const atlas = numberAtlas(counts);
    const block = this.material({
      vertexShader: `attribute vec3 tint; attribute float glyph; attribute vec4 slide; attribute vec2 arrive; varying vec3 vN; varying vec3 vW; varying vec3 vTint; varying vec2 vFace; varying float vGlyph; varying float vDanger; varying vec3 vSize; varying vec3 vAt;
        void main(){
          vec4 w=modelMatrix*instanceMatrix*vec4(position,1.); w.xz+=slide.xy*sin(slide.z*uFall+slide.w); vec3 c=instanceMatrix[3].xyz; float h=instanceMatrix[0][0]*.5;
          vN=normalize(normal/vec3(instanceMatrix[0][0],instanceMatrix[1][1],instanceMatrix[2][2])); vW=w.xyz; vTint=tint; vFace=position.xz+.5; vGlyph=glyph; vAt=position; vSize=vec3(instanceMatrix[0][0],instanceMatrix[1][1],instanceMatrix[2][2]);
          float out_=max(abs(uMe.x-arrive.x),abs(uMe.z-arrive.y))-h-${BODY.toFixed(2)};
          float ahead=uMe.y-c.y;
          vDanger=smoothstep(.9,-.4,out_)*smoothstep(190.,120.,ahead)*step(-h*3.,ahead);
          gl_Position=projectionMatrix*viewMatrix*w;
        }`,
      fragmentShader: `varying vec3 vN; varying vec3 vW; varying vec3 vTint; varying vec2 vFace; varying float vGlyph; varying float vDanger; varying vec3 vSize; varying vec3 vAt;
        void main(){
          vec3 n=normalize(vN), v=normalize(cameraPosition-vW);
          vec3 base=mix(vTint,vec3(.90,.17,.09),vDanger);
          float light=dot(vTint,vec3(.3,.6,.1));
          float top=smoothstep(.6,.95,n.y), side=1.-smoothstep(.2,.6,abs(n.y));
          // Pressed ribs down the sides, a raised frame round the lid.
          vec3 p=vAt*vSize; float run=abs(n.x)>abs(n.z)?p.z:p.x, half_=vSize.x*.5;
          float inside=step(abs(run),half_*.80)*step(abs(p.y),vSize.y*.42)*side;
          float wave=run*6.2832/1.15, rib=sin(wave), slope=cos(wave)*(1.-pow(abs(rib),6.))*.62*inside;
          float calm=smoothstep(150.,35.,distance(vW,cameraPosition)); slope*=calm;
          if(abs(n.x)>abs(n.z)) n=normalize(n+vec3(0.,0.,-slope)); else n=normalize(n+vec3(-slope,0.,0.));
          vec2 q=abs(vFace-.5)*2.; float lid=max(q.x,q.y), wide=.45/half_;
          float groove=smoothstep(wide*.35,0.,abs(lid-(1.-wide*2.2)))*top*calm;
          float wall=max(abs(p.y)/(vSize.y*.5),abs(run)/half_), lip=smoothstep(.80,.84,wall)*side;
          float sun=max(dot(n,uSun),0.), up=n.y*.5+.5;
          vec3 c=base*(vec3(1.16,1.05,.84)*sun*1.02+mix(vec3(.30,.33,.30),vec3(.42,.55,.68),up)*.98);
          c*=1.-groove*.42; c*=1.-.24*inside*calm*(.5-.5*rib); c*=1.+.08*lip;
          c*=mix(1.,.62,smoothstep(.1,-.5,vAt.y)*side);                                 // darker towards the bottom
          float grime=noise(p.xz*1.7+p.y*2.3)*.6+noise(vec2(run*5.,p.y*.7))*.4; c*=.90+.18*grime*calm+.09*(1.-calm);
          vec2 cell=vec2(mod(vGlyph,16.),floor(vGlyph/16.));
          float ink=texture2D(uAtlas,(cell+clamp((vFace-.5)*1.12+.5,.02,.98))/16.).r;
          vec3 mark=mix(mix(vec3(1.,.98,.91),vec3(.04,.20,.15),step(.52,light)),vec3(1.,.98,.91),vDanger);
          c=mix(c,mark*(.62+.46*sun),ink*top);
          vec3 r=reflect(-v,n); float f=pow(1.-max(dot(n,v),0.),4.);
          c=mix(c,skyColor(r),.05+.38*f); c+=vec3(1.,.9,.7)*pow(max(dot(r,uSun),0.),38.)*.28;
          c+=vec3(.9,.12,.02)*vDanger*.10;
          float near=smoothstep(1.5,7.,distance(vW,cameraPosition));
          if(near<hash(gl_FragCoord.xy)) discard;
          gl_FragColor=vec4(grade(haze(c,vW,520.,1.)),1.);
        }`,
    });
    block.uniforms = { ...this.uniforms, uAtlas: { value: atlas } };
    block.fragmentShader = "uniform sampler2D uAtlas;\n" + block.fragmentShader;
    const box = new RoundedBoxGeometry(1, 1, 1, 3, 0.09);
    const rod = new RoundedBoxGeometry(1, 1, 1, 2, 0.12);
    const rail = this.material({
      vertexShader: `varying vec3 vW; varying float vUp; void main(){ vec4 w=instanceMatrix*vec4(position,1.); vW=w.xyz; vUp=normal.y; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `varying vec3 vW; varying float vUp; void main(){ gl_FragColor=vec4(grade(haze(mix(vec3(.05,.20,.25),vec3(.09,.30,.35),vUp),vW,520.,1.)),1.); }`,
    });
    const m = new THREE.Matrix4();
    course.weeks.forEach((blocks, week) => {
      if (!blocks.length) return;
      const geometry = box.clone();
      const tint = new Float32Array(blocks.length * 3), glyph = new Float32Array(blocks.length);
      const slide = new Float32Array(blocks.length * 4), arrive = new Float32Array(blocks.length * 2);
      const mesh = new THREE.InstancedMesh(geometry, block, blocks.length);
      blocks.forEach((b, i) => {
        this.slots.set(b, { mesh, i });
        new THREE.Color(GREENS[levelOf(b.day.count, year.max)]).convertLinearToSRGB().toArray(tint, i * 3);
        glyph[i] = Math.max(0, counts.indexOf(b.day.count));
        if (b.slide) slide.set([b.slide.x, b.slide.z, b.slide.rate, b.slide.phase], i * 4);
        const spot = blockAt(b, b.arrive);
        arrive.set([spot.x, spot.z], i * 2);
        mesh.setMatrixAt(i, m.makeScale(b.half * 2, b.tall * 2, b.half * 2).setPosition(b.x, -b.depth - b.tall, b.z));
      });
      geometry.setAttribute("tint", new THREE.InstancedBufferAttribute(tint, 3));
      geometry.setAttribute("slide", new THREE.InstancedBufferAttribute(slide, 4));
      geometry.setAttribute("arrive", new THREE.InstancedBufferAttribute(arrive, 2));
      geometry.setAttribute("glyph", new THREE.InstancedBufferAttribute(glyph, 1));
      mesh.frustumCulled = false;
      this.course.add(mesh);
      this.weeks.push({ mesh, y: -(LEAD + week * GAP) });
      // The rail a sliding block runs on, so its path can be read from far above.
      const movers = blocks.filter((b) => b.slide);
      if (!movers.length) return;
      const rails = new THREE.InstancedMesh(rod, rail, movers.length);
      movers.forEach((b, i) => rails.setMatrixAt(i, m.makeScale(b.slide!.x * 2 + 0.7, 0.7, b.slide!.z * 2 + 0.7).setPosition(b.x, -b.depth - b.tall, b.z)));
      rails.frustumCulled = false;
      this.course.add(rails);
      this.weeks.push({ mesh: rails, y: -(LEAD + week * GAP) });
    });

    // Month names hang at the edge of the drop, facing up.
    let month = -1;
    for (const day of year.days) {
      if (day.date.getUTCMonth() === month || day.date.getUTCDate() > 7) continue;
      month = day.date.getUTCMonth();
      const map = wordTexture(day.date.toLocaleString("en-GB", { month: "long", timeZone: "UTC" }));
      const label = new THREE.Mesh(new THREE.PlaneGeometry(92, 23).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map, color: 0xfffaec, transparent: true, depthWrite: false, toneMapped: false, fog: false }));
      label.renderOrder = 6; // over the clouds: it is the only date you get
      label.position.set(0, -(LEAD + (day.week - 0.4) * GAP), -36);
      this.course.add(label);
      this.weeks.push({ mesh: label, y: label.position.y });
    }
    this.life = buildLife(course, this.ground, this.uniforms.uTime);
    this.course.add(this.buildClouds(course), this.buildGround(year), this.life.group);
    this.renderer.compile(this.scene, this.camera); // hitch now, not mid-fall
  }

  /** Clouds ring the drop, never in the way, so speed has something to pass. Each is a few lit volumes, baked by art/clouds.py. */
  private buildClouds(course: Course) {
    let salt = 9;
    const rand = () => (salt = (salt * 16807) % 2147483647) / 2147483647;
    const puffs: { x: number; y: number; z: number; size: number; kind: number; flip: number }[] = [];
    const bank = (x: number, y: number, z: number, wide: number) => {
      const n = 3 + Math.floor(rand() * 3);
      for (let k = 0; k < n; k++) {
        const a = rand() * 6.28, out = k ? wide * (0.3 + rand() * 0.45) : 0;
        puffs.push({ x: x + Math.cos(a) * out, y: y + (rand() - 0.5) * wide * 0.5, z: z + Math.sin(a) * out * 0.8, size: wide * (k ? 0.8 + rand() * 0.7 : 1.7), kind: Math.floor(rand() * 4), flip: rand() < 0.5 ? -1 : 1 });
      }
    };
    for (let i = 0; i < 46; i++) {
      const angle = i * 2.4 + rand(), far = 100 + rand() * 230;
      bank(Math.cos(angle) * far, 20 - (i / 46) * (course.length + 40), Math.sin(angle) * far, 34 + rand() * 52);
    }
    // A broken deck far out, for the horizon when you look across.
    for (let i = 0; i < 26; i++) {
      const angle = i * 2.4, far = 900 + rand() * 1900;
      bank(Math.cos(angle) * far, 60 - rand() * 330, Math.sin(angle) * far, 190 + rand() * 260);
    }
    puffs.sort((a, b) => a.y - b.y); // drawn from the bottom up, which is back to front when you look down
    const geometry = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(1, 1);
    geometry.index = quad.index;
    geometry.setAttribute("position", quad.getAttribute("position"));
    geometry.setAttribute("spot", new THREE.InstancedBufferAttribute(new Float32Array(puffs.flatMap((p) => [p.x, p.y, p.z, p.size])), 4));
    geometry.setAttribute("look", new THREE.InstancedBufferAttribute(new Float32Array(puffs.flatMap((p) => [p.kind, p.flip])), 2));
    geometry.instanceCount = puffs.length;
    const cloud = this.material({
      transparent: true, depthWrite: false,
      vertexShader: `attribute vec4 spot; attribute vec2 look; varying vec2 vUv; varying vec3 vW; varying float vDown; varying float vFade; varying vec4 vSky;
        void main(){
          vec3 right=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]), up=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
          vec3 c=spot.xyz; c.x+=sin(uTime*.05+spot.y)*3.;
          vec3 to=normalize(c-cameraPosition); vDown=smoothstep(.35,.75,-to.y);
          vec3 w=c+(right*position.x+up*position.y)*spot.w*1.25; vW=w;
          vUv=vec2((position.x*look.y+.5+look.x)/4.,position.y+.5);
          vFade=smoothstep(spot.w*.3,spot.w*1.1,distance(c,cameraPosition));
          vec3 v=w-cameraPosition; float l=length(v); vSky=vec4(skyColor(v/l),min(.85,1.-exp(-pow(l/1500.,1.4))));
          gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
        }`,
      fragmentShader: `uniform sampler2D uMap; varying vec2 vUv; varying vec3 vW; varying float vDown; varying float vFade; varying vec4 vSky;
        void main(){
          vec4 a=texture2D(uMap,vec2(vUv.x,.5+vUv.y*.5)), b=texture2D(uMap,vec2(vUv.x,vUv.y*.5));
          a.a*=smoothstep(.315,.43,vUv.y+.035*sin(vUv.x*61.)+.02*sin(vUv.x*143.)); vec4 t=mix(a,b,vDown); t.a*=vFade; if(t.a<.004) discard;
          gl_FragColor=vec4(grade(mix(t.rgb*(1.-uStorm*vec3(.58,.52,.45)),vSky.rgb,vSky.a)),t.a);
        }`,
    });
    cloud.uniforms = { ...this.uniforms, uMap: { value: models.clouds } };
    const mesh = new THREE.Mesh(geometry, cloud);
    mesh.frustumCulled = false;
    mesh.renderOrder = 5;
    return mesh;
  }

  /** The ground is farmland, and the middle of it is your graph. */
  private buildGround(year: Year) {
    const group = new THREE.Group();
    // Your year, sown: each day is a field, greener for more commits, with its own rows.
    const field = 64, edge = 8, wide = year.weeks * field + edge * 2, tall = 7 * field + edge * 2;
    const canvas = document.createElement("canvas");
    canvas.width = wide; canvas.height = tall;
    const c = canvas.getContext("2d")!;
    c.fillStyle = "#5f7f3f"; c.fillRect(0, 0, wide, tall);
    const crops = ["#b9d465", "#6fae48", "#3d8a41", "#1f6638"];
    for (const d of year.days) {
      const x = edge + d.week * field + 3, y = edge + d.row * field + 3, size = field - 6;
      c.fillStyle = d.count ? crops[levelOf(d.count, year.max)] : ["#e0c67c", "#d8bb6c", "#e7d192"][(d.week * 5 + d.row * 3) % 3];
      c.fillRect(x, y, size, size);
      c.fillStyle = d.count ? "rgb(10 50 20 / .16)" : "rgb(120 80 20 / .14)";
      const upright = (d.week * 7 + d.row * 5) % 3 > 0;
      for (let k = 2; k < size; k += 6) upright ? c.fillRect(x + k, y, 2.4, size) : c.fillRect(x, y + k, size, 2.4);
    }
    const map = new THREE.CanvasTexture(canvas);
    map.anisotropy = 8;
    // A field is 40 m. West, north, width and depth of the sown strip in metres.
    const strip = new THREE.Vector4((-year.weeks / 2) * 40 - 5, -180 - 5, (wide / field) * 40, (tall / field) * 40);
    const land = this.material({
      vertexShader: `varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `varying vec3 vW;
        void main(){
          vec3 c=texture2D(uMap,vec2(vW.x,-vW.z)/2560.+.5).rgb; float d=distance(vW,cameraPosition);
          vec2 g=(vW.xz-uStrip.xy)/uStrip.zw; vec3 sown=texture2D(uGraph,vec2(g.x,1.-g.y)).rgb;
          c=mix(c,sown,step(0.,g.x)*step(g.x,1.)*step(0.,g.y)*step(g.y,1.));
          float close=smoothstep(420.,40.,d);
          if(d<420.){
          float rows=sin(vW.x*1.6+floor(vW.z/40.)*2.)*.5+.5; c*=1.-rows*.10*close;
          c*=.94+(noise(vW.xz*.35)-.5)*.16*close+(noise(vW.xz*2.7)-.5)*.22*smoothstep(120.,15.,d);
          }
          // The landing meadow, mown in rings.
          float r=length(vW.xz); if(r<46.){ float a=atan(vW.z,vW.x), rim=41.+noise(vec2(a*3.,1.))*3.;
          vec3 grass=mix(vec3(.30,.52,.16),vec3(.42,.63,.20),step(.5,fract(r/6.)))*(.86+noise(vW.xz*.6)*.16+noise(vW.xz*5.)*.18*close);
          c=mix(c,grass,smoothstep(rim,rim-1.2,r));
          float ring=(smoothstep(.55,.35,abs(r-9.))+smoothstep(1.6,1.4,r))*(.75+.25*noise(vW.xz*4.));
          c=mix(c,vec3(1.,.98,.92),clamp(ring,0.,1.)*.92); }
          // Cloud shadows drift over the land, and your own shadow comes up to meet you.
          c*=1.-.34*smoothstep(.52,.72,noise(vW.xz*.0021+uTime*.004)*.7+noise(vW.xz*.0062)*.3)*smoothstep(60.,300.,d);
          float high=uMe.y-vW.y; vec2 shade=uMe.xz-uSun.xz/uSun.y*(high+8.*uOpen);
          c*=1.-uOpen*.5*smoothstep(4.9+high*.03,3.7-min(3.,high*.05),length((vW.xz-shade)*vec2(1.,.92)))*smoothstep(130.,20.,high);
          c=mix(c,c*vec3(1.10,1.02,.84),.6); c*=1.-uStorm*vec3(.52,.46,.38);
          gl_FragColor=vec4(grade(haze(c,vW,5200.,mix(.66,1.,smoothstep(8000.,20000.,d)))),1.);
        }`,
    });
    land.uniforms = { ...this.uniforms, uMap: { value: models.land }, uGraph: { value: map }, uStrip: { value: strip } };
    land.fragmentShader = "uniform sampler2D uMap; uniform sampler2D uGraph; uniform vec4 uStrip;\n" + land.fragmentShader;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(44000, 44000).rotateX(-Math.PI / 2), land);
    mesh.position.y = this.ground;
    group.add(mesh);
    return group;
  }

  /** The frame as it is now, copied out while the picture still exists. */
  still() {
    this.renderer.render(this.scene, this.camera);
    const copy = document.createElement("canvas");
    copy.width = this.renderer.domElement.width; copy.height = this.renderer.domElement.height;
    copy.getContext("2d")!.drawImage(this.renderer.domElement, 0, 0);
    return copy;
  }

  /** Where the friend's fall is now, or nothing to hide it. They are always level with you: speed never depends on steering. */
  ghost(d: Diver | undefined, name: string, now: number, input: { x: number; z: number }) {
    const g = this.friend.group;
    g.visible = this.tag.visible = !!d;
    if (!d) return;
    this.see(name);
    g.position.set(d.x, -d.depth, d.z);
    g.rotation.set(d.vz * 0.03, 0, -d.vx * 0.04);
    this.friend.spare.visible = d.spares > 0;
    this.friend.fly(now + 1.7, 0, 0, input, Math.min(0.3, Math.hypot(d.vx, d.vz) / 90));
    this.tag.position.set(d.x, -d.depth + 0.6, d.z - 1.5);
  }

  /** The friend's diver, see-through and named. */
  private see(name: string) {
    const g = this.friend.group;
    if (!g.userData.see) {
      g.userData.see = true;
      // Drawn after the clouds, depth first: only its nearest surface shows, so it reads as one see-through
      // figure instead of flickering against clouds or showing its arms through its body.
      const depth = new THREE.MeshBasicMaterial({ colorWrite: false });
      const meshes: THREE.Mesh[] = [];
      g.traverse((o) => { if (o instanceof THREE.Mesh) meshes.push(o); });
      for (const o of meshes) {
        o.castShadow = o.receiveShadow = false;
        for (const m of [o.material].flat() as THREE.Material[]) Object.assign(m, { transparent: true, opacity: 0.4, depthWrite: false });
        o.renderOrder = 9;
        const first = o instanceof THREE.SkinnedMesh ? new THREE.SkinnedMesh(o.geometry, depth) : new THREE.Mesh(o.geometry, depth);
        if (first instanceof THREE.SkinnedMesh) first.bind((o as THREE.SkinnedMesh).skeleton, (o as THREE.SkinnedMesh).bindMatrix);
        first.renderOrder = 8;
        o.add(first);
      }
    }
    if (this.tagged !== name) {
      this.tagged = name;
      this.tag.material.map?.dispose();
      this.tag.material.map = wordTexture("@" + name);
      this.tag.material.needsUpdate = true;
      this.tag.scale.set(2.8, 0.7, 1);
      this.tag.material.opacity = 0.85;
      this.tag.renderOrder = 10;
    }
  }
  cut() { this.snap = true; this.kick.set(0, 0, 0); this.push.set(0, 0, 0); this.bank = 0; }

  /** Something just missed you: shove the diver and the camera away from it. */
  jolt(x: number, z: number, hard = 1) {
    if (this.reduced) return;
    const far = Math.hypot(x, z) || 1;
    this.push.x += (x / far) * 13 * hard; this.push.z += (z / far) * 13 * hard;
  }

  /**
   * scene: seconds into the plane scene, or undefined once out. mist: 1 is all white, 0 is clear.
   * stage 0: just out of the plane. 1: falling. Fractions sweep between them.
   * canopy 0..1 opens the parachute. under is the seconds since it opened; the camera chases until the flare, then drops in beside the landing.
   */
  render(d: Diver, o: { now: number; dt: number; mist?: number; scene?: number; friend?: string; stage: number; canopy: number; under: number; tumble: number; input: { x: number; z: number } }) {
    const { now, dt, stage, canopy, under, tumble } = o;
    const landed = canopy ? under - TOUCH : -1, bump = this.reduced ? 0 : 1;
    const y = -d.depth;
    this.uniforms.uTime.value = now;
    this.uniforms.uFall.value = d.time;
    this.uniforms.uMe.value.set(d.x, y, d.z);
    this.uniforms.uOpen.value = o.scene === undefined ? canopy : 0;
    const flying = o.scene === undefined && this.now, rush = flying ? THREE.MathUtils.clamp((d.speed - CALM) / (FAST - CALM), 0, 1) : 0;
    const storm = flying ? stormAt(this.now!, d.depth) : 0;
    this.uniforms.uRush.value = this.reduced ? 0 : rush;
    this.uniforms.uStorm.value = storm;
    this.sun.intensity = 4.4 - storm * 2.2;
    this.rubble.visible = storm > 0 && !this.reduced; // reduced motion keeps the dark sky, not the whirl
    this.wisps.visible = !!flying && !this.reduced && stage > 0.3 && canopy < 0.3;
    this.life?.update(now, y);
    this.uniforms.uMist.value = o.mist ?? 0;
    this.mist.visible = !!o.mist;
    this.streaks.visible = stage > 0.3 && canopy < 0.3;

    const tall = this.camera.aspect < 0.8, wide = tall ? 1.75 : 1;
    if (o.scene !== undefined) return this.renderScene(o.scene, now, tall, o.friend);
    this.intro.hide();
    const g = this.diver.group;
    g.visible = true;
    this.diver.spare.visible = d.spares > 0;
    if (this.now) this.others.render(d, this.now, now);
    if (this.hidden !== d.broken) this.breakBlocks(d.broken);
    // Knees take the landing, then he stands up out of it.
    const squat = landed < 0 ? 0 : Math.min(1, landed / 0.09) * (1 - THREE.MathUtils.smoothstep(landed, 0.22, 0.75));
    g.position.set(d.x, y - squat * 0.5, d.z);
    // The chute catches him and his body swings under it.
    const swing = canopy && landed < 0 ? bump * Math.exp(-2.2 * under) * Math.sin(under * 6.5) * 0.75 : 0;
    const lean = Math.min(1, dt * 9);
    const upright = Math.max(canopy, 1 - Math.min(1, stage * 1.4));
    g.rotation.x += (THREE.MathUtils.lerp(d.vz * 0.03, Math.PI / 2, upright) + swing + tumble * 5.1 - g.rotation.x) * (tumble || this.snap ? 1 : lean);
    g.rotation.z += (-d.vx * 0.04 * (1 - upright) + tumble * 3.7 - g.rotation.z) * (tumble || this.snap ? 1 : lean);
    // He leaves facing you and rolls round as he drops.
    g.rotation.y = Math.PI * (1 - Math.min(1, stage * 1.3)) ** 2;
    // The kick from a near miss: a spring that settles in about half a second.
    const h = Math.min(dt, 1 / 30);
    this.kick.addScaledVector(this.push, h);
    this.push.addScaledVector(this.kick, -170 * h).multiplyScalar(Math.exp(-7 * h));
    this.diver.fly(now, upright, tumble, o.input, rush * 0.7 + Math.min(0.3, Math.hypot(d.vx, d.vz) / 90), this.kick.x * 0.6, squat);
    this.burst.at(this.reduced ? -1 : landed, d.x, this.ground, d.z);
    this.chute.visible = canopy > 0.02;
    // Once he is down it has nothing to hold: it tips over behind him and settles on the grass.
    const sunk = landed < 0 ? 0 : THREE.MathUtils.smoothstep(landed, 0.15, 2.1), over = sunk * sunk * (3 - 2 * sunk);
    if (over) this.uniforms.uOpen.value = 1 - over; // the grass draws the chute's shadow
    this.chute.position.set(d.x, y + 1.2 - over * 2.6, d.z - over * 1.5);
    this.chute.rotation.set(swing * 0.3 - over * 1.6, over * 0.3, 0);
    const open = canopy < 0.55 ? canopy / 0.55 : 1 + Math.sin((canopy - 0.55) * 14) * 0.08 * (1 - canopy);
    const flap = sunk > 0 && !this.reduced ? Math.sin(now * 5) * 0.02 : 0;
    this.chute.scale.set(0.15 + 0.85 * open + over * 0.12, 0.5 + 0.5 * open, (0.15 + 0.85 * open) * (1 - over * (0.78 + flap)));

    if (canopy > 0.5 && y - this.ground < 120) this.shade(d.x, this.ground, d.z - 18, 48);
    else this.shade(d.x, y, d.z, stage < 0.62 ? 15 : canopy > 0 ? 9 : 5);
    const p = this.plane.group;
    p.visible = stage < 0.62;
    p.position.set(0, 0, -d.time * 6 - d.time * d.time * 30);
    p.rotation.set(0, 0, 0);
    this.plane.spin(now);

    // Behind the ramp, then overhead with the drop opening up below.
    const s = stage * stage * (3 - 2 * stage), k = canopy * canopy * (3 - 2 * canopy), level = canopy ? THREE.MathUtils.smoothstep(under, TOUCH - 0.95, TOUCH - 0.1) : 0;
    const side = new THREE.Vector3(d.x + SIDE_EYE.x, y + SIDE_EYE.y, d.z + SIDE_EYE.z * wide);
    const above = new THREE.Vector3(d.x * 0.93, y + (tall ? 15 : 10) - rush * 1.2, d.z * 0.93 + 4.6);
    const drift = new THREE.Vector3(d.x + (tall ? 5 : 6), y + (tall ? 4.5 : 3.4), d.z + (tall ? 19 : 13));
    drift.lerpVectors(new THREE.Vector3(d.x + 3, y + 13.5, d.z + (tall ? 17 : 12.5)), drift, level);
    const want = side.lerp(above, s).lerp(drift, k);
    const aim = new THREE.Vector3(d.x + SIDE_LOOK.x, y + SIDE_LOOK.y, d.z + SIDE_LOOK.z).lerp(new THREE.Vector3(d.x * 0.93, y - 30, d.z * 0.93 - 7.5), s).lerp(new THREE.Vector3(d.x, y + THREE.MathUtils.lerp(-9, tall ? -1.6 : 1.7, level), d.z - 5 * (1 - level)), k);
    // Follow sideways softly; stay locked to the fall itself.
    const ease = this.snap ? 1 : 1 - Math.exp(-dt * 10);
    this.eye.lerp(new THREE.Vector3(want.x, want.y - y, want.z), ease);
    this.look.lerp(new THREE.Vector3(aim.x, aim.y - y, aim.z), ease);
    this.camera.position.set(this.eye.x, this.eye.y + y, this.eye.z);
    if (this.ground) this.camera.position.y = Math.max(this.ground + 1.5, this.camera.position.y);
    if (tumble && !this.reduced) this.camera.position.x += Math.sin(now * 71) * 0.35 * Math.max(0, 1 - tumble * 2.2);
    // Caught by the chute, the camera keeps falling for a moment. At touchdown the ground shakes it.
    const caught = canopy && landed < 0 ? bump * Math.exp(-4.5 * under) * Math.sin(Math.min(Math.PI, under * 7)) : 0;
    this.camera.position.y -= caught * 7;
    const thump = landed >= 0 ? bump * Math.exp(-6.5 * landed) : 0;
    this.camera.position.y += Math.sin(landed * 62) * thump * 0.5; this.camera.position.x += Math.sin(landed * 49) * thump * 0.28;
    const free = s * (1 - k), calm = this.reduced ? 0 : free;
    this.camera.position.x += this.kick.x * calm; this.camera.position.z += this.kick.z * calm;
    // Speed and weather rattle the camera a little.
    const rattle = calm * (rush * rush * 0.035 + storm * 0.10);
    this.camera.position.x += (Math.sin(now * 41) + Math.sin(now * 67)) * rattle; this.camera.position.z += Math.sin(now * 53) * rattle;
    this.camera.lookAt(this.look.x, this.look.y + y, this.look.z);
    this.bank += ((tumble ? 0 : -d.vx * 0.0085) - this.bank) * (1 - Math.exp(-dt * 6));
    this.camera.rotateZ((this.bank + this.kick.x * 0.07) * calm);
    const diving = canopy ? bump * THREE.MathUtils.smoothstep(under, 0.5, 1.6) * (1 - level) : 0;
    const fov = (tall ? 75 : 63) + calm * rush * 17 + diving * 16 - thump * 7;
    this.camera.fov += (fov - this.camera.fov) * ease;
    this.camera.updateProjectionMatrix();
    this.snap = false;

    for (const w of this.weeks) w.mesh.visible = w.y < y + 60 && w.y > y - 900;
    this.draw(dt);
  }

  private breakBlocks(broken: Block[]) {
    const m = new THREE.Matrix4();
    for (const b of new Set([...this.hidden, ...broken])) {
      const slot = this.slots.get(b);
      if (!slot) continue;
      const size = broken.includes(b) ? 0 : 1;
      slot.mesh.setMatrixAt(slot.i, m.makeScale(b.half * 2 * size, b.tall * 2 * size, b.half * 2 * size).setPosition(b.x, -b.depth - b.tall, b.z));
      slot.mesh.instanceMatrix.needsUpdate = true;
    }
    this.hidden = broken;
  }

  private renderScene(scene: number, now: number, tall: boolean, friend?: string) {
    this.streaks.visible = this.chute.visible = this.wisps.visible = this.rubble.visible = this.burst.group.visible = false;
    this.others.hide();
    this.friend.group.visible = this.tag.visible = false;
    this.diver.spare.visible = false;
    this.diver.group.visible = true;
    this.intro.at(scene, now, tall);
    if (friend) {
      // A "Fall with me" link: the friend is in the plane too, and goes first.
      this.see(friend);
      this.friend.spare.visible = false;
      this.tag.visible = this.intro.friend(this.friend, scene, now, this.tag);
    }
    this.shade(0, 0, -4, 15);
    this.camera.position.copy(this.intro.eye);
    this.camera.lookAt(this.intro.look);
    this.camera.fov = tall ? 74 : 60;
    this.camera.updateProjectionMatrix();
    for (const w of this.weeks) w.mesh.visible = false;
    this.snap = true;
    this.draw(0);
  }

  private draw(dt: number) {
    this.dome.position.copy(this.camera.position);
    this.renderer.render(this.scene, this.camera);
    this.slow = dt > 0.024 ? this.slow + 1 : Math.max(0, this.slow - 1);
    if (this.slow > 45 && this.scale > 0.6) { this.scale -= 0.15; this.slow = 0; this.resize(); }
  }
}

function numberAtlas(counts: number[]) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 2048;
  const c = canvas.getContext("2d")!;
  c.fillStyle = "#000"; c.fillRect(0, 0, 2048, 2048);
  c.fillStyle = "#fff"; c.textAlign = "center"; c.textBaseline = "alphabetic";
  counts.forEach((n, i) => {
    const text = n > 9999 ? `${Math.floor(n / 1000)}k` : String(n);
    let size = 82;
    do c.font = `${size}px GitFall, sans-serif`; while (c.measureText(text).width > 104 && (size -= 4) > 24);
    const box = c.measureText(text);
    const mid = (box.actualBoundingBoxAscent - box.actualBoundingBoxDescent) / 2;
    c.fillText(text, (i % 16) * 128 + 64, Math.floor(i / 16) * 128 + 64 + mid, 104);
  });
  const map = new THREE.CanvasTexture(canvas);
  map.flipY = false;
  map.anisotropy = 8;
  return map;
}

function wordTexture(text: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 1024; canvas.height = 256;
  const c = canvas.getContext("2d")!;
  c.font = "164px GitFall, sans-serif"; c.fillStyle = "#fff"; c.textAlign = "center"; c.textBaseline = "middle";
  c.strokeStyle = "#0b2f3a"; c.lineWidth = 20; c.lineJoin = "round"; c.strokeText(text, 512, 132, 980); // white words, white clouds
  c.fillText(text, 512, 132, 980);
  return new THREE.CanvasTexture(canvas);
}

function buildChute() {
  const group = new THREE.Group();
  group.add(part(models.props, "chute"));
  group.visible = false;
  return group;
}
