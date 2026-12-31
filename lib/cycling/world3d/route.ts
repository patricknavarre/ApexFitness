/**
 * The road as a function of distance ridden. Everyone on the same course gets
 * the same bends, hills and scenery, so a group ride needs only "metres ridden".
 */
import { getRideCourse, gradeAtDistance, type RideCourse } from '@/lib/ride/courses';

/** Hills are drawn steeper than they are: 5% barely reads on a screen. */
export const VISUAL_GRADE_SCALE = 1.9;

const STEP = 4;
/** Table starts this far behind the start line so there is road behind the riders. */
const BACK = 480;
const BIOME_LEN = 520;
const BIOME_BLEND = 90;

export type BiomeId = 'village' | 'meadow' | 'forest' | 'lake' | 'autumn' | 'desert' | 'snow';

export type Biome = {
  id: BiomeId;
  ground: [number, number];
  hillAmp: number;
  sky: number;
  horizon: number;
  hills: number;
};

export const BIOMES: Record<BiomeId, Biome> = {
  village: { id: 'village', ground: [0x8fd45f, 0x74c24d], hillAmp: 4, sky: 0x3fa9f5, horizon: 0xd3f0ff, hills: 0x7cb8a4 },
  meadow: { id: 'meadow', ground: [0xa4dc5a, 0x7cc84a], hillAmp: 11, sky: 0x3aa0f0, horizon: 0xd8f3ff, hills: 0x80c08c },
  forest: { id: 'forest', ground: [0x5fae4c, 0x4a9645], hillAmp: 13, sky: 0x4bb0ea, horizon: 0xcdeee6, hills: 0x5d9c86 },
  lake: { id: 'lake', ground: [0x9ada66, 0x79c559], hillAmp: 8, sky: 0x2f9cf4, horizon: 0xd6f6ff, hills: 0x78aecb },
  autumn: { id: 'autumn', ground: [0xd9b650, 0xc39a3f], hillAmp: 10, sky: 0x5aa7e0, horizon: 0xffe6c4, hills: 0xc08a68 },
  desert: { id: 'desert', ground: [0xf0c27a, 0xe2a862], hillAmp: 9, sky: 0x46aee8, horizon: 0xffe3bd, hills: 0xd08a66 },
  snow: { id: 'snow', ground: [0xf5fbff, 0xdcecf8], hillAmp: 16, sky: 0x5fb2ee, horizon: 0xeaf6ff, hills: 0x9fbcd8 },
};

const TOUR: BiomeId[] = ['meadow', 'forest', 'lake', 'autumn', 'desert', 'snow'];

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(x: number, y: number) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth value noise, 0..1. */
export function noise(x: number, y: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const u = smooth(0, 1, x - xi);
  const v = smooth(0, 1, y - yi);
  return lerp(
    lerp(hash2(xi, yi), hash2(xi + 1, yi), u),
    lerp(hash2(xi, yi + 1), hash2(xi + 1, yi + 1), u),
    v
  );
}

export type RoadPoint = { x: number; y: number; z: number; heading: number };
export type BiomeMix = { a: Biome; b: Biome; t: number };

export class Route {
  readonly course: RideCourse | null;
  readonly seed: number;
  private xs: number[] = [0];
  private ys: number[] = [0];
  private zs: number[] = [0];
  private phase: [number, number];
  private tour: BiomeId[];

  constructor(courseId: string | null) {
    this.course = getRideCourse(courseId);
    let seed = 7;
    for (const ch of courseId ?? 'free') seed = (Math.imul(seed, 31) + ch.charCodeAt(0)) >>> 0;
    this.seed = seed;
    const r = rng(seed);
    this.phase = [r() * 6.28, r() * 6.28];
    const tour = [...TOUR];
    for (let i = tour.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [tour[i], tour[j]] = [tour[j]!, tour[i]!];
    }
    this.tour = ['village', ...tour];
  }

  /** Radians from straight ahead (-z). Stays under ~0.6 so the road never doubles back. */
  heading(s: number) {
    return (
      0.42 * Math.sin(s / 145 + this.phase[0]) + 0.15 * Math.sin(s / 62 + this.phase[1])
    );
  }

  private extend(i: number) {
    for (let n = this.xs.length; n <= i; n++) {
      const mid = (n - 0.5) * STEP - BACK;
      const h = this.heading(mid);
      const g = this.course && mid > 0 ? gradeAtDistance(this.course, mid) : 0;
      this.xs.push(this.xs[n - 1]! + Math.sin(h) * STEP);
      this.zs.push(this.zs[n - 1]! - Math.cos(h) * STEP);
      this.ys.push(this.ys[n - 1]! + (g / 100) * VISUAL_GRADE_SCALE * STEP);
    }
  }

  private sample(t: number[], s: number) {
    const f = Math.max(0, (s + BACK) / STEP);
    const i = Math.floor(f);
    this.extend(i + 1);
    return lerp(t[i]!, t[i + 1]!, f - i);
  }

  at(s: number): RoadPoint {
    return {
      x: this.sample(this.xs, s),
      y: this.sample(this.ys, s),
      z: this.sample(this.zs, s),
      heading: this.heading(s),
    };
  }

  /** World position beside the road. Positive lat is to the right. */
  beside(s: number, lat: number) {
    const p = this.at(s);
    return { x: p.x + Math.cos(p.heading) * lat, z: p.z + Math.sin(p.heading) * lat };
  }

  /** Slope angle of the drawn road. */
  pitch(s: number) {
    return Math.atan2(this.at(s + 1.5).y - this.at(s - 1.5).y, 3);
  }

  private smoothY(s: number) {
    let y = 0;
    for (const o of [-80, -40, 0, 40, 80]) y += this.sample(this.ys, s + o);
    return y / 5;
  }

  biomeId(n: number): BiomeId {
    if (n <= 0) return 'village';
    // Village only at the start, then again after each full tour.
    return this.tour[n % this.tour.length]!;
  }

  biome(s: number): BiomeMix {
    // The opening village is a short one.
    const q = s + BIOME_LEN * 0.45;
    const n = Math.floor(q / BIOME_LEN);
    const into = q - n * BIOME_LEN;
    return {
      a: BIOMES[this.biomeId(n)],
      b: BIOMES[this.biomeId(n + 1)],
      t: smooth(BIOME_LEN - BIOME_BLEND, BIOME_LEN, into),
    };
  }

  lakeness(s: number) {
    const { a, b, t } = this.biome(s);
    return (a.id === 'lake' ? 1 - t : 0) + (b.id === 'lake' ? t : 0);
  }

  waterY(s: number) {
    return this.smoothY(s) - 1.7;
  }

  /** Ground height at a point given in road coordinates. */
  private ground(s: number, lat: number) {
    const a = Math.abs(lat);
    const road = this.sample(this.ys, s);
    if (a < 4.5) return road - 0.14;
    const { a: b0, b: b1, t } = this.biome(s);
    const amp = lerp(b0.hillAmp, b1.hillAmp, t);
    const side = lat > 0 ? 40 : 0;
    const wet = lat > 0 ? this.lakeness(s) : 0;
    const n =
      noise(s / 85 + 50, lat / 58 + side) * 0.75 + noise(s / 31, lat / 27 + side) * 0.25;
    const hills =
      amp * (n - 0.28) * smooth(10, 95, a) + amp * 0.9 * smooth(90, 215, a);
    const y = lerp(road - 0.05, this.smoothY(s), smooth(8, 45, a));
    return y + hills * (1 - wet) - 6 * wet * smooth(8, 24, a);
  }

  /**
   * Height of the terrain mesh at road station s, offset u along world X.
   * Offsetting in X (not across the road) means the mesh can never fold on bends.
   */
  meshHeight(s: number, u: number) {
    const h = this.heading(s);
    return this.ground(s + u * Math.sin(h), u * Math.cos(h));
  }

  /** Terrain height at any world position near station s. */
  heightAt(x: number, z: number, s: number) {
    let q = s;
    for (let i = 0; i < 6; i++) {
      q += (this.sample(this.zs, q) - z) / Math.cos(this.heading(q));
    }
    return this.meshHeight(q, x - this.sample(this.xs, q));
  }
}
