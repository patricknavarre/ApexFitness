/** Renders the ride: streams road and scenery past, moves the riders, films it. */
import * as THREE from 'three';
import { Cyclist } from './cyclist';
import { PROPS, propDef, type PropId } from './props';
import { Route, lerp, noise, rng, smooth, VISUAL_GRADE_SCALE } from './route';
import { CHUNK, scatter, type Placed } from './scatter';
import { Model, ToonKit } from './toon';

export type CameraMode = 'chase' | 'bars' | 'front';

export type WorldRider = {
  id: string;
  name: string;
  color: number;
  /** Metres since the start, and performance.now() when that was known. */
  d: number;
  at: number;
  /** km/h */
  v: number;
  cadence: number;
  /** False while paused or waiting: holds still. */
  moving: boolean;
  /** Metres right of the centre line. Agreed by everyone in the group. */
  lane: number;
  /** Finish time in seconds, once over the line. */
  finished?: number | null;
};

export type WorldInput = {
  self: WorldRider;
  others: WorldRider[];
  /** False shows the start-line beauty shot. */
  riding: boolean;
  /** Slope of the road when no course is loaded. */
  gradePct: number;
  camera: CameraMode;
  unit: 'kmh' | 'mph';
  reducedMotion: boolean;
};

const AHEAD = 10;
const BEHIND = 2;
const ROAD_HALF = 4.2;
const COLS = [-230, -170, -125, -90, -65, -46, -34, -25, -18, -12.5, -8.5, -6, -4.8, -3.4, 0, 3.4, 4.8, 6, 8.5, 12.5, 18, 25, 34, 46, 65, 90, 125, 170, 230];
const ROWS = 12;

type Chunk = { group: THREE.Group; props: Placed[] };
type Actor = {
  bike: Cyclist;
  d: number;
  lane: number;
  cadence: number;
  speed: number;
};

const tmpColor = new THREE.Color();
const tmpColor2 = new THREE.Color();
const mixHex = (a: number, b: number, t: number, out: THREE.Color) =>
  out.setHex(a).lerp(tmpColor2.setHex(b), t);

function hashId(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (Math.imul(h, 31) + id.charCodeAt(i)) >>> 0;
  return h;
}

export class RideEngine {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.12, 1500);
  /** Tilts under the riders when the grade comes from the SIM slider. */
  private world = new THREE.Group();
  private kit = new ToonKit();
  private route: Route;
  private chunks = new Map<number, Chunk>();
  private propGroup = new THREE.Group();
  private propMeshes = new Map<PropId, { paint: THREE.InstancedMesh; ink: THREE.InstancedMesh | null; cap: number }>();
  private propGeos = new Map<PropId, THREE.BufferGeometry>();
  private banners = new Map<string, THREE.Object3D>();
  private actors = new Map<string, Actor>();
  private locals: { bike: Cyclist; d: number; v: number }[] = [];
  private sky: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private ridges: THREE.Mesh[] = [];
  private clouds = new THREE.Group();
  private balloons = new THREE.Group();
  private fog = new THREE.Fog(0xd3f0ff, 150, 455);
  private sun = new THREE.DirectionalLight(0xfff3da, 2.5);
  private hemi = new THREE.HemisphereLight(0xe8f6ff, 0xa8c890, 1.55);
  private waterMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  private lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  private tilt = 0;
  private bank = 0;
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private camCut = true;
  private raf = 0;
  private last = 0;
  private t = 0;
  private lastStep = 0;
  private visible = true;
  private slowFrames = 0;
  private frames = 0;
  private quality = 2;
  private ro: ResizeObserver;
  private io: IntersectionObserver;
  private disposed = false;

  constructor(
    private host: HTMLElement,
    private input: WorldInput,
    private courseId: string | null
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    const phone = window.matchMedia('(pointer: coarse)').matches;
    if (phone) this.quality = 1;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.style.cssText = 'display:block;width:100%;height:100%';
    host.appendChild(this.renderer.domElement);

    this.route = new Route(courseId);
    this.scene.fog = this.fog;
    this.scene.add(this.world, this.hemi, this.sun, this.sun.target);
    this.world.add(this.propGroup);
    this.sun.castShadow = this.quality === 2;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -34;
    sc.right = sc.top = 34;
    sc.near = 10;
    sc.far = 170;
    this.sun.shadow.normalBias = 0.05;
    this.sun.shadow.bias = -0.0006;

    this.sky = this.buildSky();
    this.buildBackdrop();
    this.scene.add(this.sky, this.clouds, this.balloons);

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.io = new IntersectionObserver((e) => {
      this.visible = e[e.length - 1]?.isIntersecting ?? true;
    });
    this.io.observe(host);
    this.resize();
    this.stream(0);
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  setInput(next: WorldInput) {
    if (next.camera !== this.input.camera || next.riding !== this.input.riding) this.camCut = true;
    if (next.unit !== this.input.unit) this.clearBanners();
    this.input = next;
  }

  setCourse(id: string | null) {
    if (id === this.courseId) return;
    this.courseId = id;
    this.route = new Route(id);
    this.chunks.forEach((c) => this.dropChunk(c));
    this.chunks.clear();
    this.clearBanners();
    this.camCut = true;
  }

  // —— Backdrop ——

  private buildSky() {
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        top: { value: new THREE.Color() },
        low: { value: new THREE.Color() },
        sun: { value: new THREE.Vector3(0.45, 0.42, -0.79).normalize() },
      },
      vertexShader:
        'varying vec3 v; void main(){ v = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        uniform vec3 top; uniform vec3 low; uniform vec3 sun; varying vec3 v;
        void main(){
          vec3 d = normalize(v);
          vec3 c = mix(low, top, smoothstep(0.0, 0.5, d.y));
          float s = dot(d, sun);
          c = mix(c, vec3(1.0, 0.93, 0.62), smoothstep(0.978, 0.981, s) * 0.45);
          c = mix(c, vec3(1.0, 0.96, 0.74), smoothstep(0.988, 0.9895, s));
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    const m = new THREE.Mesh(new THREE.SphereGeometry(1200, 24, 16), mat);
    m.renderOrder = -10;
    m.frustumCulled = false;
    return m;
  }

  private buildBackdrop() {
    const r = rng(11);
    // Two rings of cartoon mountains that never get closer.
    for (const [radius, tall, seed] of [[980, 200, 3], [820, 115, 9]] as const) {
      const n = 120;
      const pos: number[] = [];
      const col: number[] = [];
      const idx: number[] = [];
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2;
        const k = i % n;
        const h = tall * (0.3 + 0.75 * noise(k / 5 + seed * 7, seed) * (0.6 + 0.4 * noise(k / 1.7, seed)));
        pos.push(Math.sin(a) * radius, -260, Math.cos(a) * radius, Math.sin(a) * radius, h, Math.cos(a) * radius);
        col.push(0, 0, 0, 1, 1, 1);
        if (i < n) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      const m = new THREE.Mesh(
        g,
        new THREE.ShaderMaterial({
          side: THREE.DoubleSide,
          fog: false,
          uniforms: { hill: { value: new THREE.Color() }, low: { value: new THREE.Color() } },
          vertexShader:
            'varying float y; void main(){ y = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
          fragmentShader: `uniform vec3 hill; uniform vec3 low; varying float y;
            void main(){ gl_FragColor = vec4(mix(low, hill, smoothstep(-10.0, 95.0, y)), 1.0);
            #include <colorspace_fragment>
            }`,
        })
      );
      m.frustumCulled = false;
      m.renderOrder = -9;
      this.ridges.push(m);
      this.scene.add(m);
    }

    const puff = new Model();
    for (const [x, y, z, s] of [[0, 0, 0, 1], [1.1, -0.15, 0, 0.75], [-1.15, -0.2, 0.1, 0.7], [0.45, 0.45, 0, 0.7], [-0.5, 0.35, -0.1, 0.62], [1.9, -0.35, 0, 0.42]] as const) {
      puff.lump(s, 0xffffff, { at: [x, y, z], scale: [1, 0.8, 0.8] }, 2);
    }
    const cg = puff.build();
    const cm = new THREE.MeshToonMaterial({ color: 0xffffff, emissive: 0x9fb8cc, emissiveIntensity: 0.55, fog: false });
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + r() * 0.3;
      const c = new THREE.Mesh(cg, cm);
      const R = 480 + r() * 240;
      c.position.set(Math.sin(a) * R, 120 + r() * 130, Math.cos(a) * R);
      c.scale.setScalar(20 + r() * 24);
      c.rotation.y = a;
      this.clouds.add(c);
    }

    const cs = [[0xff5a4d, 0xffd84d], [0x9b5cff, 0xff8ad1], [0x2f86ff, 0xffffff]] as const;
    cs.forEach(([a, b], i) => {
      const m = new Model();
      for (let k = 0; k < 10; k++) {
        m.add(
          new THREE.SphereGeometry(5, 3, 14, (k / 10) * Math.PI * 2, Math.PI / 5),
          k % 2 ? a : b,
          { scale: [1, 1.15, 1] }
        );
      }
      m.box(1.8, 1.4, 1.8, 0x9a6a42, { at: [0, -8.6, 0] });
      for (const x of [-0.8, 0.8]) for (const z of [-0.8, 0.8]) m.rod([x * 2.6, -4.9, z * 2.6], [x, -8, z], 0.06, 0x2a2738);
      const o = new THREE.Mesh(
        m.build(),
        new THREE.MeshToonMaterial({ vertexColors: true, fog: false })
      );
      o.position.set([-95, 130, 30][i]!, 58 + i * 16, [-250, -300, -380][i]!);
      o.scale.setScalar(1.5);
      this.balloons.add(o);
    });
  }

  // —— Road and land ——

  private buildChunk(n: number): Chunk {
    const { route } = this;
    const s0 = n * CHUNK;
    const step = CHUNK / ROWS;
    const o = route.at(s0);
    const group = new THREE.Group();
    group.position.set(o.x, o.y, o.z);
    const W = COLS.length;

    // One extra row at each end so normals match across the seam.
    const grid: THREE.Vector3[][] = [];
    for (let j = -1; j <= ROWS + 1; j++) {
      const s = s0 + j * step;
      const p = route.at(s);
      grid.push(COLS.map((u) => new THREE.Vector3(p.x + u - o.x, route.meshHeight(s, u) - o.y, p.z - o.z)));
    }
    const pos: number[] = [];
    const nor: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    for (let j = 0; j <= ROWS; j++) {
      const s = s0 + j * step;
      const h = route.heading(s);
      for (let i = 0; i < W; i++) {
        const v = grid[j + 1]![i]!;
        a.copy(grid[j + 1]![Math.min(W - 1, i + 1)]!).sub(grid[j + 1]![Math.max(0, i - 1)]!);
        b.copy(grid[j]![i]!).sub(grid[j + 2]![i]!);
        const nn = b.cross(a).normalize();
        pos.push(v.x, v.y, v.z);
        nor.push(nn.x, nn.y, nn.z);
        const u = COLS[i]!;
        const lat = u * Math.cos(h);
        const q = s + u * Math.sin(h);
        const mix = route.biome(q);
        const patch = smooth(0.42, 0.58, noise(q / 19, lat / 13 + 99));
        mixHex(mix.a.ground[0], mix.a.ground[1], patch, tmpColor);
        const other = new THREE.Color();
        mixHex(mix.b.ground[0], mix.b.ground[1], patch, other);
        tmpColor.lerp(other, mix.t);
        // Verge, then beach.
        if (Math.abs(lat) < 5.2) tmpColor.lerp(tmpColor2.setHex(0xe6cf9a), 0.7);
        if (lat > 7) tmpColor.lerp(tmpColor2.setHex(0xffe6a8), route.lakeness(q) * smooth(7, 11, lat));
        col.push(tmpColor.r, tmpColor.g, tmpColor.b);
        if (j < ROWS && i < W - 1) {
          const k = j * W + i;
          idx.push(k, k + 1, k + W, k + 1, k + W + 1, k + W);
        }
      }
    }
    group.add(this.surface(pos, nor, col, idx, this.kit.paint(), true));

    // Road, shoulders and paint follow the bend properly, across the heading.
    const strip = (lats: number[], colors: number[], dy: number, from = 0, to = ROWS, rows = ROWS * 2) => {
      const P: number[] = [];
      const N: number[] = [];
      const C: number[] = [];
      const I: number[] = [];
      for (let j = 0; j <= rows; j++) {
        const s = s0 + (from + ((to - from) * j) / rows) * step;
        const p = route.at(s);
        lats.forEach((lat, i) => {
          P.push(p.x + Math.cos(p.heading) * lat - o.x, p.y + dy - o.y, p.z + Math.sin(p.heading) * lat - o.z);
          N.push(0, 1, 0);
          tmpColor.setHex(colors[i]!).toArray(C, C.length);
          if (j < rows && i < lats.length - 1) {
            const k = j * lats.length + i;
            I.push(k, k + 1, k + lats.length, k + 1, k + lats.length + 1, k + lats.length);
          }
        });
      }
      return [P, N, C, I] as const;
    };
    const tar = 0x646b80;
    const R = ROAD_HALF;
    group.add(this.surface(...strip([-R, -2, 0, 2, R], [tar, 0x6d7489, tar, 0x6d7489, tar], 0.02), this.kit.paint(), true));
    for (const x of [-R + 0.22, R - 0.34]) {
      group.add(this.surface(...strip([x, x + 0.12], [0xffffff, 0xffffff], 0.045), this.lineMat, false));
    }
    for (let j = 0; j < ROWS; j += 2) {
      group.add(this.surface(...strip([-0.08, 0.08], [0xffffff, 0xffffff], 0.045, j, j + 0.75, 2), this.lineMat, false));
    }

    // Water
    if (Math.max(route.lakeness(s0 - 60), route.lakeness(s0 + CHUNK / 2), route.lakeness(s0 + CHUNK + 60)) > 0.05) {
      const us = [9, 14, 19, 30, 60, 120, 230];
      const P: number[] = [];
      const N: number[] = [];
      const C: number[] = [];
      const I: number[] = [];
      for (let j = 0; j <= ROWS; j++) {
        const s = s0 + j * step;
        const p = route.at(s);
        us.forEach((u, i) => {
          const q = s + u * Math.sin(p.heading);
          P.push(p.x + u - o.x, route.waterY(q) - o.y, p.z - o.z);
          N.push(0, 1, 0);
          const foam = 1 - smooth(12, 22, u);
          mixHex(0x2fb4e8, 0xc9f6ff, foam, tmpColor);
          if (noise(q / 7, u / 9) > 0.72) tmpColor.lerp(tmpColor2.setHex(0xffffff), 0.28);
          tmpColor.toArray(C, C.length);
          if (j < ROWS && i < us.length - 1) {
            const k = j * us.length + i;
            I.push(k, k + 1, k + us.length, k + 1, k + us.length + 1, k + us.length);
          }
        });
      }
      group.add(this.surface(P, N, C, I, this.waterMat, false));
    }

    this.world.add(group);
    return { group, props: scatter(route, n) };
  }

  private surface(
    pos: readonly number[],
    nor: readonly number[],
    col: readonly number[],
    idx: readonly number[],
    mat: THREE.Material,
    shadow: boolean
  ) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos as number[], 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor as number[], 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col as number[], 3));
    g.setIndex(idx as number[]);
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = shadow;
    return m;
  }

  private dropChunk(c: Chunk) {
    this.world.remove(c.group);
    c.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
  }

  /** Keep the chunks around `d` loaded, building at most a couple per frame once under way. */
  private stream(d: number, budget = Infinity) {
    const c = Math.floor(d / CHUNK);
    let changed = false;
    this.chunks.forEach((ch, n) => {
      if (n < c - BEHIND || n > c + AHEAD) {
        this.dropChunk(ch);
        this.chunks.delete(n);
        changed = true;
      }
    });
    // Nearest first.
    for (const n of [c, c - 1, c + 1, c + 2, c - 2, c + 3, c + 4, c + 5, c + 6, c + 7, c + 8, c + 9, c + 10]) {
      if (this.chunks.has(n) || budget <= 0) continue;
      this.chunks.set(n, this.buildChunk(n));
      budget--;
      changed = true;
    }
    if (changed) {
      this.fillProps(d);
      this.fillBanners(c);
    }
  }

  private fillProps(d: number) {
    const base = this.route.at(Math.floor(d / CHUNK) * CHUNK);
    this.propGroup.position.set(base.x, base.y, base.z);
    const by = new Map<PropId, Placed[]>();
    this.chunks.forEach((c) => {
      for (const p of c.props) {
        const l = by.get(p.id);
        if (l) l.push(p);
        else by.set(p.id, [p]);
      }
    });
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const v = new THREE.Vector3();
    const sc = new THREE.Vector3();
    for (const id of Object.keys(PROPS) as PropId[]) {
      const list = by.get(id) ?? [];
      let e = this.propMeshes.get(id);
      if (!list.length) {
        if (e) {
          e.paint.count = 0;
          if (e.ink) e.ink.count = 0;
        }
        continue;
      }
      if (!e || e.cap < list.length) e = this.makeInstances(id, Math.ceil(list.length * 1.5) + 8);
      list.forEach((p, i) => {
        m.compose(
          v.set(p.x - base.x, p.y - base.y, p.z - base.z),
          q.setFromAxisAngle(up, p.yaw),
          sc.setScalar(p.scale)
        );
        e!.paint.setMatrixAt(i, m);
      });
      e.paint.count = list.length;
      e.paint.instanceMatrix.needsUpdate = true;
      if (e.ink) e.ink.count = list.length;
    }
  }

  private makeInstances(id: PropId, cap: number) {
    const old = this.propMeshes.get(id);
    if (old) {
      this.propGroup.remove(old.paint);
      if (old.ink) this.propGroup.remove(old.ink);
      old.paint.dispose();
      old.ink?.dispose();
    }
    const def = propDef(id);
    let geo = this.propGeos.get(id);
    if (!geo) this.propGeos.set(id, (geo = def.build().build()));
    const paint = new THREE.InstancedMesh(geo, this.kit.paint(def.motion), cap);
    paint.castShadow = def.shadow !== false;
    paint.receiveShadow = false;
    paint.frustumCulled = false;
    this.propGroup.add(paint);
    const ink = new THREE.InstancedMesh(geo, this.kit.ink(def.ink ?? 0.035, def.motion), cap);
    ink.instanceMatrix = paint.instanceMatrix;
    ink.frustumCulled = false;
    this.propGroup.add(ink);
    const e = { paint, ink, cap };
    this.propMeshes.set(id, e);
    return e;
  }

  // —— Arches over the road ——

  private clearBanners() {
    this.banners.forEach((b) => this.dropBanner(b));
    this.banners.clear();
  }

  private dropBanner(b: THREE.Object3D) {
    this.world.remove(b);
    b.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      const m = o.material as THREE.Material;
      if (m instanceof THREE.MeshBasicMaterial && m.map) {
        m.map.dispose();
        m.dispose();
      }
    });
  }

  private fillBanners(c: number) {
    const lo = (c - BEHIND) * CHUNK;
    const hi = (c + AHEAD + 1) * CHUNK;
    const want = new Map<string, { s: number; text: string; big: boolean }>();
    const len = this.route.course?.lengthMeters ?? 0;
    if (lo <= 0) want.set('start', { s: 3, text: 'START', big: true });
    if (len) {
      for (let k = Math.max(1, Math.ceil(lo / len)); k * len <= hi; k++) {
        want.set(`fin${k}`, { s: k * len, text: 'FINISH', big: true });
      }
    }
    const mile = this.input.unit === 'mph';
    const every = mile ? 1609.34 : 1000;
    for (let k = Math.max(1, Math.ceil(lo / every)); k * every <= hi; k++) {
      const s = k * every;
      if (len && Math.abs(s - Math.round(s / len) * len) < 60) continue;
      want.set(`${mile ? 'mi' : 'km'}${k}`, { s, text: mile ? `${k} MI` : `${k} KM`, big: false });
    }
    this.banners.forEach((b, k) => {
      if (want.has(k)) return;
      this.dropBanner(b);
      this.banners.delete(k);
    });
    want.forEach((w, k) => {
      if (!this.banners.has(k)) this.banners.set(k, this.makeBanner(w.s, w.text, w.big));
    });
  }

  private makeBanner(s: number, text: string, big: boolean) {
    const g = new THREE.Group();
    const p = this.route.at(s);
    const w = 11.6;
    const h = big ? 1.7 : 1.25;
    const top = 5.6;
    const c = big ? 0xe5533d : 0x2f86ff;
    const frame = new Model()
      .cyl(0.42, 0.5, top + h, c, { at: [-w / 2, (top + h) / 2 - 0.3, 0] }, 12)
      .cyl(0.42, 0.5, top + h, c, { at: [w / 2, (top + h) / 2 - 0.3, 0] }, 12)
      .ball(0.6, 0xffd84d, { at: [-w / 2, top + h, 0] })
      .ball(0.6, 0xffd84d, { at: [w / 2, top + h, 0] })
      .box(w, h + 0.25, 0.5, c, { at: [0, top + h / 2, 0] })
      .build();
    const f = new THREE.Mesh(frame, this.kit.paint());
    f.castShadow = true;
    f.add(new THREE.Mesh(frame, this.kit.ink(0.04)));
    g.add(f);

    const cv = document.createElement('canvas');
    cv.width = 1024;
    cv.height = Math.round((1024 * h) / (w - 1));
    const x = cv.getContext('2d')!;
    x.fillStyle = big ? '#fff' : '#fff8dc';
    x.fillRect(0, 0, cv.width, cv.height);
    if (big) {
      const q = cv.height / 4;
      x.fillStyle = '#2a2738';
      for (let i = 0; i < 6; i++) {
        for (let j = 0; j < 4; j++) {
          if ((i + j) % 2) continue;
          x.fillRect(i * q, j * q, q, q);
          x.fillRect(cv.width - (i + 1) * q, j * q, q, q);
        }
      }
    }
    x.fillStyle = big ? '#d63f2a' : '#1f63c9';
    x.font = `900 ${Math.round(cv.height * 0.78)}px "Arial Rounded MT Bold", "DM Sans", system-ui, sans-serif`;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(text, cv.width / 2, cv.height * 0.54);
    const map = new THREE.CanvasTexture(cv);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    for (const side of [1, -1]) {
      const face = new THREE.Mesh(
        new THREE.PlaneGeometry(w - 1, h),
        new THREE.MeshBasicMaterial({ map })
      );
      face.position.set(0, top + h / 2, side * 0.27);
      if (side < 0) face.rotation.y = Math.PI;
      g.add(face);
    }
    if (big) {
      // Chequered line on the tarmac
      const m = new Model();
      for (let i = 0; i < 16; i++) {
        for (let j = 0; j < 2; j++) {
          m.box(0.5, 0.01, 0.5, (i + j) % 2 ? 0x2a2738 : 0xffffff, { at: [-3.75 + i * 0.5, 0.05, -0.25 + j * 0.5] });
        }
      }
      const l = new THREE.Mesh(m.build(), this.kit.paint());
      l.rotation.x = this.route.pitch(s);
      g.add(l);
    }
    g.position.set(p.x, p.y, p.z);
    g.rotation.y = -p.heading;
    this.world.add(g);
    return g;
  }

  // —— Riders ——

  /** Where a rider is now, given what we last heard. */
  private static expected(r: WorldRider, now: number) {
    if (!r.moving) return r.d;
    return r.d + (r.v / 3.6) * Math.min(3, Math.max(0, (now - r.at) / 1000));
  }

  private stepActor(r: WorldRider, dt: number, now: number, cut: boolean) {
    let a = this.actors.get(r.id);
    if (a && a.bike.color !== r.color) {
      a.bike.dispose();
      a.bike = new Cyclist(this.kit, r.color, hashId(r.id));
      this.world.add(a.bike.root);
    }
    if (!a) {
      a = {
        bike: new Cyclist(this.kit, r.color, r.id === 'self' ? 0 : hashId(r.id)),
        d: r.d,
        lane: r.lane,
        cadence: 0,
        speed: 0,
      };
      this.world.add(a.bike.root);
      this.actors.set(r.id, a);
    }
    const want = RideEngine.expected(r, now);
    const before = a.d;
    const target = r.moving ? r.v / 3.6 : 0;
    a.speed += (target - a.speed) * Math.min(1, dt * 3);
    const gap = want - a.d;
    if (cut || Math.abs(gap) > 40) a.d = want;
    else {
      // Glide towards the truth, never rolling backwards.
      const pull = r.moving ? gap * 0.9 : gap * 2.5;
      a.d += Math.max(0, a.speed + pull) * dt;
      if (!r.moving && a.d > want) a.d = Math.max(want, a.d - dt * 2);
    }
    a.cadence += ((r.moving ? r.cadence : 0) - a.cadence) * Math.min(1, dt * 4);
    const rolled = Math.abs(a.d - before) > 5 ? 0 : a.d - before;
    a.lane += (r.lane - a.lane) * (cut ? 1 : Math.min(1, dt * 2));
    this.place(a.bike, a.d, a.lane, 1);
    a.bike.update(dt, rolled, this.input.reducedMotion ? 0 : a.cadence, this.bankAt(a.d, a.speed));
    return a;
  }

  private bankAt(d: number, speed: number) {
    const k = (this.route.heading(d + 6) - this.route.heading(d - 2)) / 8;
    // Exaggerated: real lean on these bends would be invisible.
    return -Math.max(-0.35, Math.min(0.35, k * speed * speed * 0.5));
  }

  private place(c: Cyclist, d: number, lat: number, dir: 1 | -1) {
    const p = this.route.at(d);
    c.root.position.set(p.x + Math.cos(p.heading) * lat, p.y + 0.03, p.z + Math.sin(p.heading) * lat);
    c.root.rotation.set(this.route.pitch(d) * dir, -p.heading + (dir < 0 ? Math.PI : 0), 0, 'YXZ');
  }

  /** A few locals out for a spin the other way, when riding alone. */
  private stepLocals(d: number, dt: number) {
    const on = this.input.riding && this.input.others.length === 0 && !this.input.reducedMotion;
    if (!on) {
      this.locals.forEach((l) => l.bike.dispose());
      this.locals = [];
      return;
    }
    while (this.locals.length < 2) {
      const i = this.locals.length;
      const bike = new Cyclist(this.kit, [4, 5][i]!, i + 1);
      this.world.add(bike.root);
      this.locals.push({ bike, d: d + 170 + i * 260, v: 6 + i });
    }
    for (const l of this.locals) {
      l.d -= l.v * dt;
      if (l.d < d - 30 || l.d > d + 700) l.d = d + 330 + Math.random() * 260;
      this.place(l.bike, l.d, -2.4, -1);
      l.bike.update(dt, l.v * dt, 74, -this.bankAt(l.d, l.v));
    }
  }

  // —— Frame ——

  private resize() {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    const cap = this.quality === 2 ? 2 : this.quality === 1 ? 1.5 : 1;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cap));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Step detail down if this machine can't keep up. */
  private watchSpeed(ms: number) {
    this.frames++;
    if (ms > 30 && ms < 400) this.slowFrames++;
    if (this.frames < 120) return;
    if (this.slowFrames > 60 && this.quality > 0) {
      this.quality--;
      this.sun.castShadow = false;
      this.resize();
    }
    this.frames = this.slowFrames = 0;
  }

  private frame = (now: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
    const ms = now - this.last;
    this.last = now;
    if (!this.visible) {
      this.camCut = true;
      return;
    }
    this.watchSpeed(ms);
    this.step(Math.min(0.1, ms / 1000), now);
    this.renderer.render(this.scene, this.camera);
  };

  private step(dt: number, now: number) {
    const { input } = this;
    // Reduced motion: no scrolling. The view cuts to where you are every few seconds.
    let cut = false;
    if (input.reducedMotion) {
      if (now - this.lastStep < 3000 && !this.camCut && this.lastStep > 0) return;
      this.lastStep = now;
      cut = true;
      dt = 0;
    }
    this.t += dt;
    this.kit.time.value = this.t;

    const me = this.stepActor(input.self, dt, now, cut || atRest(input));
    const ids = new Set(['self']);
    for (const r of input.others) {
      ids.add(r.id);
      const a = this.stepActor(r, dt, now, cut);
      a.bike.setTag(r.name);
      a.bike.root.visible = a.d > me.d - 60 && a.d < me.d + AHEAD * CHUNK;
    }
    this.actors.forEach((a, id) => {
      if (ids.has(id)) return;
      a.bike.dispose();
      this.actors.delete(id);
    });
    me.bike.setTag(!input.riding && input.others.length ? input.self.name : null);
    this.stepLocals(me.d, dt);
    this.stream(me.d, cut ? Infinity : 2);

    this.applyTilt(me.d, dt, cut);
    this.film(me, input, dt, cut);
    this.dress(me.d);
  }

  private applyTilt(d: number, dt: number, cut: boolean) {
    const want = this.route.course ? 0 : Math.atan((this.input.gradePct / 100) * VISUAL_GRADE_SCALE);
    this.tilt += (want - this.tilt) * (cut ? 1 : Math.min(1, dt * 1.2));
    const p = this.route.at(d);
    const pivot = new THREE.Vector3(p.x, p.y, p.z);
    const axis = new THREE.Vector3(Math.cos(p.heading), 0, Math.sin(p.heading));
    this.world.quaternion.setFromAxisAngle(axis, this.tilt);
    this.world.position.copy(pivot).sub(pivot.clone().applyQuaternion(this.world.quaternion));
  }

  private film(me: Actor, input: WorldInput, dt: number, cut: boolean) {
    const mode = input.riding ? input.camera : 'line';
    const d = me.d;
    const lat = me.lane;
    const pos = new THREE.Vector3();
    const look = new THREE.Vector3();
    const point = (s: number, l: number, h: number, out: THREE.Vector3) => {
      const q = this.route.at(s);
      return out.set(q.x + Math.cos(q.heading) * l, q.y + h, q.z + Math.sin(q.heading) * l);
    };
    let fov = 58;
    let stiff = 9;
    const tall = this.camera.aspect < 1.1;
    if (mode === 'bars') {
      point(d - 0.3, lat, 1.6, pos);
      point(d + 10, lerp(lat, 0, 0.5), -0.15, look);
      fov = 72;
      stiff = 40;
    } else if (mode === 'front') {
      point(d + 5.2, lat - 2.6, 1.5, pos);
      point(d - 1.5, lat + 0.2, 1.05, look);
      fov = 50;
      stiff = 30;
    } else if (mode === 'chase') {
      const fast = Math.min(1, me.speed / 14);
      point(d - (tall ? 6.4 : 5.2) - fast * 0.8, lat * 0.8 + 0.5, 2.55, pos);
      point(d + 9, lat * 0.5, 1.15, look);
      fov = 56 + fast * 9;
    } else {
      // Start line: drift around in front of the line-up.
      const n = input.others.length;
      const a = input.reducedMotion ? 0.35 : 0.35 + Math.sin(this.t * 0.22) * 0.4;
      const R = 4.6 + n * 0.75;
      const mid = n ? 0 : lat;
      point(d + Math.cos(a) * R, mid - Math.sin(a) * R, 1.75, pos);
      point(d, mid, n ? 1.15 : 0.98, look);
      fov = 48;
      stiff = 6;
    }
    if (mode === 'chase' || mode === 'bars') {
      // Stay nearer level than the road, so climbs rear up and descents drop away.
      const flat = this.route.at(d).y + (mode === 'bars' ? -0.15 : 1.15);
      look.y = lerp(flat, look.y, 0.35);
    }
    // Never under the ground on a hill.
    const floor = this.route.heightAt(pos.x, pos.z, d) + 0.7;
    if (pos.y < floor) pos.y = floor;
    me.bike.setBodyVisible(mode !== 'bars');

    // Smooth the camera relative to the rider, so speed never makes it lag behind.
    const o = me.bike.root.position;
    pos.sub(o);
    look.sub(o);
    const k = this.camCut || cut ? 1 : 1 - Math.exp(-dt * stiff);
    this.camPos.lerp(pos, k);
    this.camLook.lerp(look, k);
    this.camCut = false;
    this.camera.position.copy(this.camPos).add(o);
    const aim = this.camLook.clone().add(o);
    // Half the SIM tilt goes to the camera, half shows as slope ahead.
    if (this.tilt) {
      this.camera.position.applyQuaternion(this.world.quaternion).add(this.world.position);
      const full = aim.clone().applyQuaternion(this.world.quaternion).add(this.world.position);
      aim.lerp(full, 0.3);
    }
    const bank = this.bankAt(d, me.speed) * (mode === 'bars' ? 0.5 : 0.22);
    this.bank += (bank - this.bank) * Math.min(1, dt * 3);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(aim);
    if (!input.reducedMotion && mode !== 'line') this.camera.rotateZ(this.bank);
    if (Math.abs(this.camera.fov - fov) > 0.05) {
      this.camera.fov += (fov - this.camera.fov) * k;
      this.camera.updateProjectionMatrix();
    }
  }

  /** Sky, fog and light follow the rider and the scenery. */
  private dress(d: number) {
    const m = this.route.biome(d + 60);
    const u = this.sky.material.uniforms;
    const top = u.top!.value as THREE.Color;
    const low = u.low!.value as THREE.Color;
    mixHex(m.a.sky, m.b.sky, m.t, top);
    mixHex(m.a.horizon, m.b.horizon, m.t, low);
    this.fog.color.copy(low);
    this.ridges.forEach((r, i) => {
      const ru = (r.material as THREE.ShaderMaterial).uniforms;
      const hill = ru.hill!.value as THREE.Color;
      mixHex(m.a.hills, m.b.hills, m.t, hill);
      hill.lerp(low, i === 0 ? 0.55 : 0.25);
      (ru.low!.value as THREE.Color).copy(low);
      r.position.copy(this.camera.position);
    });
    const c = this.camera.position;
    this.sky.position.copy(c);
    this.clouds.position.copy(c);
    this.clouds.rotation.y = this.t * 0.004;
    this.balloons.position.copy(c);
    this.balloons.children.forEach((b, i) => {
      b.position.y = 58 + i * 16 + Math.sin(this.t * 0.3 + i * 2) * 4;
    });
    const p = this.route.at(d + 10);
    this.sun.target.position.set(p.x, p.y, p.z);
    this.sun.position.set(p.x + 38, p.y + 72, p.z + 30);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.io.disconnect();
    this.actors.forEach((a) => a.bike.dispose());
    this.locals.forEach((l) => l.bike.dispose());
    this.clearBanners();
    this.chunks.forEach((c) => this.dropChunk(c));
    this.propMeshes.forEach((e) => {
      e.paint.dispose();
      e.ink?.dispose();
    });
    this.propGeos.forEach((g) => g.dispose());
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    });
    this.kit.dispose();
    this.waterMat.dispose();
    this.lineMat.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

/** Reset to the line instantly instead of gliding when nothing is being ridden. */
function atRest(input: WorldInput) {
  return !input.riding && input.self.d === 0;
}
