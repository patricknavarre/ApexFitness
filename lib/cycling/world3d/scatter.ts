/** Decides what stands where. Same seed, same world, on every rider's screen. */
import type { BiomeId, Route } from './route';
import { rng } from './route';
import type { PropId } from './props';

export type Placed = {
  id: PropId;
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
};

export const CHUNK = 48;

const pick = <T,>(r: () => number, xs: readonly T[]) => xs[Math.floor(r() * xs.length)]!;

export function scatter(route: Route, n: number): Placed[] {
  const out: Placed[] = [];
  const r = rng(route.seed ^ Math.imul(n + 1000, 2654435761));
  const s0 = n * CHUNK;
  const mix = route.biome(s0 + CHUNK / 2);
  const biome: BiomeId = r() < mix.t ? mix.b.id : mix.a.id;

  /** `face`: 'road' turns +z to the road, otherwise a yaw relative to it. */
  const put = (
    id: PropId,
    s: number,
    lat: number,
    opt: { face?: 'road' | number; scale?: number; y?: number; dy?: number } = {}
  ) => {
    const wetHere = lat > 8 && route.lakeness(s) > 0.15;
    if (wetHere && opt.y === undefined) return;
    const { x, z } = route.beside(s, lat);
    const h = route.heading(s);
    const yaw =
      opt.face === undefined
        ? r() * Math.PI * 2
        : opt.face === 'road'
          ? -h - (Math.sign(lat) * Math.PI) / 2
          : -h + opt.face;
    const y = (opt.y ?? route.heightAt(x, z, s) - 0.12) + (opt.dy ?? 0);
    out.push({ id, x, y, z, yaw, scale: opt.scale ?? 1 });
  };
  const sides = [-1, 1] as const;
  const along = () => s0 + r() * CHUNK;
  const fill = (ids: readonly PropId[], count: number, near: number, far: number, lo = 0.8, hi = 1.4) => {
    for (let i = 0; i < count; i++) {
      // Denser close to the road, where it is seen going past.
      const lat = near + (far - near) * r() ** 1.5;
      put(pick(r, ids), along(), lat * (r() < 0.5 ? -1 : 1), { scale: lo + r() * (hi - lo) });
    }
  };
  const fence = (side: 1 | -1, lat = 7.2) => {
    for (let s = s0; s < s0 + CHUNK; s += 4) put('fence', s, side * lat, { face: Math.PI / 2 });
  };
  const fans = (count: number) => {
    const c = along();
    const side = r() < 0.5 ? -1 : 1;
    for (let i = 0; i < count; i++) {
      put(pick(r, ['fanA', 'fanB', 'fanC', 'fanD'] as const), c + i * 1.1 + r() * 0.4, side * (5.9 + r() * 0.9), {
        face: 'road',
        scale: 0.9 + r() * 0.2,
      });
    }
  };
  const flowers = ['flowersPink', 'flowersBlue', 'flowersRed'] as const;
  const landmark = ((n % 5) + 5) % 5 === 2;
  const lmSide = r() < 0.5 ? -1 : 1;

  // A crowd at the start line.
  if (n === 0 || n === -1) {
    for (const side of sides) {
      for (let s = n === 0 ? 1 : -14; s < (n === 0 ? 26 : 0); s += 1.25) {
        put(pick(r, ['fanA', 'fanB', 'fanC', 'fanD'] as const), s + r() * 0.4, side * (6 + r() * 0.5), { face: 'road' });
      }
    }
  }

  switch (biome) {
    case 'village': {
      for (const side of sides) {
        for (let s = s0 + 6; s < s0 + CHUNK; s += 12) {
          if (r() < 0.86) {
            put(pick(r, ['houseRed', 'houseBlue', 'houseGreen', 'shopA', 'shopB'] as const), s, side * (13.5 + r() * 2.5), {
              face: 'road',
              scale: 0.95 + r() * 0.2,
            });
          }
        }
        for (let s = s0 + 12; s < s0 + CHUNK; s += 24) put('lamp', s, side * 6.9, { face: 'road' });
      }
      put('bunting', s0 + 30, 0, { face: 0 });
      if (landmark) put('church', s0 + 20, lmSide * 36, { face: 'road' });
      fill(['roundTree', 'bush', ...flowers], 14, 24, 90);
      fans(4);
      break;
    }
    case 'meadow': {
      fence(-1);
      fence(1);
      fill(['cow', 'sheep', 'sheep', 'hay'], 9, 11, 45, 0.95, 1.15);
      fill(['roundTree', 'bush', 'roundTree'], 15, 14, 130, 0.9, 1.7);
      fill(flowers, 26, 5.6, 16, 0.9, 1.5);
      if (landmark) {
        const which = pick(r, ['windmill', 'barn', 'castle'] as const);
        const s = s0 + 24;
        const lat = lmSide * (which === 'castle' ? 74 : 30);
        put(which, s, lat, { face: 'road', scale: which === 'castle' ? 1.3 : 1.05 });
        if (which === 'windmill') {
          const m = out[out.length - 1]!;
          out.push({
            ...m,
            id: 'blades',
            x: m.x + Math.sin(m.yaw) * 3.0,
            y: m.y + 9.6 * m.scale,
            z: m.z + Math.cos(m.yaw) * 3.0,
          });
        }
      }
      break;
    }
    case 'forest': {
      fill(['pine', 'pine', 'darkTree', 'roundTree'], 50, 8.5, 90, 0.9, 1.9);
      fill(['bush', 'rock', ...flowers], 20, 5.8, 22, 0.7, 1.2);
      if (landmark) put('cabin', s0 + 24, lmSide * 20, { face: 'road', scale: 1.1 });
      break;
    }
    case 'lake': {
      const w = route.waterY(s0 + 24);
      for (let s = s0; s < s0 + CHUNK; s += 4) {
        const p = route.beside(s, 7);
        if (route.lakeness(s) > 0.15) put('fence', s, 7, { face: Math.PI / 2, y: route.heightAt(p.x, p.z, s) - 0.1 });
      }
      for (let i = 0; i < 2; i++) {
        const s = along();
        if (route.lakeness(s) > 0.9) put('sailboat', s, 34 + r() * 90, { y: route.waterY(s) - 0.15, scale: 1 + r() * 0.7 });
      }
      if (landmark && route.lakeness(s0 + 24) > 0.9) put('lighthouse', s0 + 24, 38, { y: w, scale: 1.15 });
      fill(['roundTree', 'darkTree', 'pine'], 24, 13, 110, 0.9, 1.6);
      fill([...flowers, 'bush'], 16, 5.6, 14);
      if (r() < 0.45) put(pick(r, ['houseBlue', 'houseRed', 'cabin'] as const), s0 + 24, -17, { face: 'road' });
      break;
    }
    case 'autumn': {
      fill(['orangeTree', 'redTree', 'orangeTree', 'pine'], 36, 9, 100, 0.9, 1.7);
      fill(['pumpkin', 'pumpkin', 'hay', 'bush'], 16, 6.4, 24, 0.9, 1.4);
      if (r() < 0.5) fence(lmSide);
      if (landmark) put('barn', s0 + 24, lmSide * 28, { face: 'road' });
      break;
    }
    case 'desert': {
      fill(['cactus', 'cactus', 'redRock'], 20, 7.5, 90, 0.8, 1.7);
      fill(['redRock', 'flowersPink'], 12, 5.8, 18, 0.4, 0.8);
      if (r() < 0.65) put('mesa', s0 + 24, lmSide * (62 + r() * 55), { scale: 0.9 + r() * 0.9, dy: -1 });
      break;
    }
    case 'snow': {
      fill(['snowPine', 'snowPine', 'snowRock'], 40, 8.5, 110, 0.9, 1.8);
      fill(['snowRock'], 7, 6, 14, 0.5, 0.9);
      if (r() < 0.5) put('snowman', along(), (r() < 0.5 ? -1 : 1) * (7.5 + r() * 2), { face: 'road' });
      if (landmark) put('snowCabin', s0 + 24, lmSide * 20, { face: 'road', scale: 1.1 });
      break;
    }
  }
  if (biome !== 'village' && r() < 0.2) fans(3 + Math.floor(r() * 3));
  return out;
}
