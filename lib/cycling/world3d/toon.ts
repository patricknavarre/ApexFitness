/** Cartoon look: stepped lighting, ink outlines, and a little modelling kit. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type Motion = 'none' | 'hop' | 'sway' | 'spin' | 'bob';

const MOTION_GLSL: Record<Motion, string> = {
  none: '',
  hop: 'transformed.y += abs(sin(uTime * 5.5 + instanceMatrix[3].x * 3.0)) * 0.28;',
  sway: 'transformed.x += sin(uTime * 1.6 + instanceMatrix[3].z) * 0.012 * position.y * position.y * 0.35;',
  spin: 'float a = uTime * 0.9 + instanceMatrix[3].x; transformed.xy = mat2(cos(a), sin(a), -sin(a), cos(a)) * transformed.xy;',
  bob: 'transformed.y += sin(uTime * 1.3 + instanceMatrix[3].x) * 0.12;',
};

export class ToonKit {
  readonly time = { value: 0 };
  private gradient: THREE.DataTexture;
  private cache = new Map<string, THREE.Material>();

  constructor() {
    this.gradient = new THREE.DataTexture(
      new Uint8Array([120, 195, 255]),
      3,
      1,
      THREE.RedFormat
    );
    this.gradient.needsUpdate = true;
  }

  private once<T extends THREE.Material>(key: string, make: () => T): T {
    let m = this.cache.get(key);
    if (!m) this.cache.set(key, (m = make()));
    return m as T;
  }

  private animate(m: THREE.Material, key: string, motion: Motion, extra = '') {
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = this.time;
      sh.vertexShader =
        `uniform float uTime;\nattribute vec3 ink;\n` +
        sh.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>\n${extra}\n${MOTION_GLSL[motion]}`
        );
    };
    m.customProgramCacheKey = () => key;
  }

  /** Vertex-coloured, step-shaded. */
  paint(motion: Motion = 'none') {
    const key = `paint-${motion}`;
    return this.once(key, () => {
      const m = new THREE.MeshToonMaterial({
        vertexColors: true,
        gradientMap: this.gradient,
      });
      if (motion !== 'none') this.animate(m, key, motion);
      return m;
    });
  }

  /** Dark shell pushed out along smoothed normals, drawn inside out. */
  ink(width: number, motion: Motion = 'none') {
    const key = `ink-${motion}-${width}`;
    return this.once(key, () => {
      const m = new THREE.MeshBasicMaterial({ color: 0x2a2738, side: THREE.BackSide });
      this.animate(m, key, motion, `transformed += ink * ${width.toFixed(4)};`);
      return m;
    });
  }

  dispose() {
    this.cache.forEach((m) => m.dispose());
    this.gradient.dispose();
  }
}

type Place = {
  at?: [number, number, number];
  rot?: [number, number, number];
  scale?: [number, number, number] | number;
};

/** Collects coloured primitives and merges them into one geometry. */
export class Model {
  private parts: THREE.BufferGeometry[] = [];

  add(geo: THREE.BufferGeometry, color: number, p: Place = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    g.deleteAttribute('uv');
    const s = p.scale ?? 1;
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(...(p.at ?? [0, 0, 0])),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...(p.rot ?? [0, 0, 0]))),
      typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s)
    );
    g.applyMatrix4(m);
    const pos = g.getAttribute('position');
    const nor = g.getAttribute('normal');
    const c = new THREE.Color(color);
    const col = new Float32Array(pos.count * 3);
    // Outline direction: average the normals of corners that share a position,
    // so hard edges don't split open.
    const sums = new Map<string, THREE.Vector3>();
    const keys: string[] = [];
    for (let i = 0; i < pos.count; i++) {
      c.toArray(col, i * 3);
      const k = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
      keys.push(k);
      const v = sums.get(k) ?? new THREE.Vector3();
      v.x += nor.getX(i);
      v.y += nor.getY(i);
      v.z += nor.getZ(i);
      sums.set(k, v);
    }
    sums.forEach((v) => v.normalize());
    const ink = new Float32Array(pos.count * 3);
    keys.forEach((k, i) => sums.get(k)!.toArray(ink, i * 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('ink', new THREE.BufferAttribute(ink, 3));
    this.parts.push(g);
    return this;
  }

  box(w: number, h: number, d: number, color: number, p?: Place) {
    return this.add(new THREE.BoxGeometry(w, h, d), color, p);
  }
  cyl(top: number, bottom: number, h: number, color: number, p?: Place, seg = 10) {
    return this.add(new THREE.CylinderGeometry(top, bottom, h, seg), color, p);
  }
  cone(r: number, h: number, color: number, p?: Place, seg = 9) {
    return this.add(new THREE.ConeGeometry(r, h, seg), color, p);
  }
  ball(r: number, color: number, p?: Place, seg = 12) {
    return this.add(new THREE.SphereGeometry(r, seg, Math.ceil(seg * 0.7)), color, p);
  }
  /** Low-poly lump: foliage, rocks, clouds. */
  lump(r: number, color: number, p?: Place, detail = 1) {
    return this.add(new THREE.IcosahedronGeometry(r, detail), color, p);
  }
  ring(r: number, tube: number, color: number, p?: Place, seg = 24) {
    return this.add(new THREE.TorusGeometry(r, tube, 6, seg), color, p);
  }
  capsule(r: number, len: number, color: number, p?: Place) {
    return this.add(new THREE.CapsuleGeometry(r, len, 4, 10), color, p);
  }
  /** Rod between two points. */
  rod(a: [number, number, number], b: [number, number, number], r: number, color: number) {
    const va = new THREE.Vector3(...a);
    const d = new THREE.Vector3(...b).sub(va);
    const len = d.length();
    const e = new THREE.Euler().setFromQuaternion(
      new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        d.clone().divideScalar(len)
      )
    );
    const mid = va.addScaledVector(d, 0.5);
    return this.cyl(r, r, len, color, { at: [mid.x, mid.y, mid.z], rot: [e.x, e.y, e.z] }, 7);
  }
  /** Gable roof, ridge along z. */
  roof(w: number, h: number, d: number, color: number, p?: Place) {
    const s = new THREE.Shape();
    s.moveTo(-w / 2, 0);
    s.lineTo(w / 2, 0);
    s.lineTo(0, h);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false });
    g.translate(0, 0, -d / 2);
    return this.add(g, color, p);
  }

  build() {
    const g = mergeGeometries(this.parts);
    if (!g) throw new Error('Model parts could not be merged');
    this.parts.forEach((q) => q.dispose());
    return g;
  }
}
