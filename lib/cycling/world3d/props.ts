/** Everything that stands beside the road, modelled from simple shapes. */
import * as THREE from 'three';
import { Model, type Motion } from './toon';

type PropDef = { build: () => Model; motion?: Motion; ink?: number; shadow?: boolean };

const WOOD = 0x9a6a42;
const DARK = 0x2a2738;
const WHITE = 0xffffff;

const windowRow = (m: Model, xs: number[], y: number, z: number, c = 0xbfe8ff) => {
  for (const x of xs) {
    m.box(0.95, 1.15, 0.12, WHITE, { at: [x, y, z] });
    m.box(0.7, 0.9, 0.16, c, { at: [x, y, z] });
  }
  return m;
};

/** Houses face +z; placement turns them to the road. */
const house = (wall: number, roof: number, shop = false) => () => {
  const m = new Model()
    .box(7, 4.6, 6, wall, { at: [0, 2.3, 0] })
    .roof(7, 2.7, 6, wall, { at: [0, 4.6, 0], scale: [1, 1, 0.98] })
    .box(4.75, 0.3, 7, roof, { at: [-2.0, 5.95, 0], rot: [0, 0, 0.66] })
    .box(4.75, 0.3, 7, roof, { at: [2.0, 5.95, 0], rot: [0, 0, -0.66] })
    .box(0.8, 1.7, 0.8, 0xb5634a, { at: [1.9, 7.1, -1.4] })
    .box(1.2, 2.1, 0.16, roof, { at: [0, 1.05, 3.03] })
    .ball(0.08, 0xffd84d, { at: [0.38, 1.05, 3.15] }, 6);
  windowRow(m, [-2.2, 2.2], shop ? 3.6 : 1.8, 3.02);
  if (!shop) windowRow(m, [-2.2, 0, 2.2], 3.75, 3.02);
  if (shop) {
    m.box(2, 1.5, 0.14, 0xbfe8ff, { at: [-2.2, 1.35, 3.02] });
    m.box(2, 1.5, 0.14, 0xbfe8ff, { at: [2.2, 1.35, 3.02] });
    for (let i = 0; i < 8; i++) {
      m.box(0.86, 0.12, 1.4, i % 2 ? WHITE : roof, { at: [-3.01 + i * 0.86, 2.55, 3.6], rot: [0.35, 0, 0] });
    }
  } else {
    for (const x of [-2.2, 2.2]) {
      m.box(1.2, 0.25, 0.35, WOOD, { at: [x, 1.1, 3.2] });
      [0xff6fb5, 0xffd84d, 0xff5a4d].forEach((c, i) => {
        m.ball(0.17, c, { at: [x - 0.36 + i * 0.36, 1.33, 3.25] }, 6);
      });
    }
  }
  return m;
};

const roundTree = (a: number, b: number) => () =>
  new Model()
    .cyl(0.22, 0.34, 2.4, WOOD, { at: [0, 1.2, 0] }, 7)
    .lump(1.75, a, { at: [0, 3.7, 0] }, 2)
    .lump(1.15, b, { at: [1.05, 3.0, 0.4] })
    .lump(1.1, a, { at: [-1.05, 3.15, -0.3] })
    .lump(1.0, b, { at: [0.2, 4.9, 0.25] });

const pine = (a: number, b: number, snow = false) => () => {
  const m = new Model().cyl(0.2, 0.3, 1.4, WOOD, { at: [0, 0.6, 0] }, 7);
  ([[1.9, 2.5, 2.2], [1.5, 2.2, 3.7], [1.05, 2.0, 5.1]] as const).forEach(([r, h, y], i) => {
    m.cone(r, h, i % 2 ? b : a, { at: [0, y, 0] });
    if (snow) m.cone(r * 0.62, h * 0.62, WHITE, { at: [0, y + h * 0.23, 0] });
  });
  return m;
};

const cow = () => {
  const m = new Model()
    .box(0.85, 0.9, 1.7, WHITE, { at: [0, 1.1, 0] })
    .box(0.88, 0.5, 0.6, DARK, { at: [0, 1.32, 0.35] })
    .box(0.88, 0.4, 0.4, DARK, { at: [0, 1.0, -0.55] })
    .box(0.55, 0.6, 0.6, WHITE, { at: [0, 1.65, 1.05] })
    .box(0.6, 0.28, 0.25, 0xffb3b8, { at: [0, 1.48, 1.38] })
    .box(0.95, 0.14, 0.2, DARK, { at: [0, 1.88, 0.95] });
  for (const x of [-0.28, 0.28]) {
    for (const z of [-0.6, 0.6]) m.box(0.2, 0.7, 0.2, WHITE, { at: [x, 0.35, z] });
    m.ball(0.06, DARK, { at: [x * 0.6, 1.75, 1.36] }, 6);
  }
  return m;
};

const sheep = () => {
  const m = new Model()
    .lump(0.62, 0xfffaf0, { at: [0, 0.85, 0], scale: [0.9, 0.85, 1.2] }, 2)
    .lump(0.3, 0xfffaf0, { at: [0, 1.3, 0.55] })
    .ball(0.25, DARK, { at: [0, 1.12, 0.75], scale: [0.8, 1, 1.1] }, 8);
  for (const x of [-0.22, 0.22]) for (const z of [-0.35, 0.35]) m.cyl(0.06, 0.06, 0.5, DARK, { at: [x, 0.25, z] }, 6);
  return m;
};

/** Roadside supporter with arms up. Hops. */
const fan = (shirt: number, skin: number, hair: number) => () =>
  new Model()
    .capsule(0.24, 0.42, shirt, { at: [0, 0.98, 0] })
    .cyl(0.1, 0.09, 0.6, 0x3c5aa8, { at: [-0.12, 0.35, 0] }, 7)
    .cyl(0.1, 0.09, 0.6, 0x3c5aa8, { at: [0.12, 0.35, 0] }, 7)
    .ball(0.25, skin, { at: [0, 1.62, 0] })
    .ball(0.26, hair, { at: [0, 1.7, -0.05], scale: [1.02, 0.85, 1] })
    .ball(0.035, DARK, { at: [-0.09, 1.62, 0.235] }, 6)
    .ball(0.035, DARK, { at: [0.09, 1.62, 0.235] }, 6)
    .box(0.13, 0.045, 0.03, 0xc9463d, { at: [0, 1.52, 0.232] })
    .rod([-0.24, 1.2, 0], [-0.46, 1.85, 0.08], 0.065, skin)
    .rod([0.24, 1.2, 0], [0.46, 1.85, 0.08], 0.065, skin);

const tuft = (c: number) => () => {
  const m = new Model();
  for (const [x, z, h] of [[0, 0, 0.5], [0.35, 0.2, 0.4], [-0.3, 0.25, 0.45], [0.1, -0.35, 0.38]] as const) {
    m.cyl(0.025, 0.03, h, 0x4a9645, { at: [x, h / 2, z] }, 5);
    m.ball(0.13, c, { at: [x, h, z] }, 6);
    m.ball(0.06, 0xffe14d, { at: [x, h + 0.09, z] }, 5);
  }
  return m;
};

const rock = (c: number, cap?: number) => () => {
  const m = new Model()
    .lump(1, c, { at: [0, 0.45, 0], scale: [1.3, 0.85, 1], rot: [0.3, 0.5, 0] }, 0)
    .lump(0.55, c, { at: [1.1, 0.25, 0.4], rot: [1, 0, 0.4] }, 0);
  if (cap) m.lump(0.8, cap, { at: [0, 0.95, 0], scale: [1.2, 0.35, 0.95] });
  return m;
};

export const PROPS = {
  houseRed: { build: house(0xffe9c9, 0xe5533d) },
  houseBlue: { build: house(0xffd1dc, 0x3f7fd1) },
  houseGreen: { build: house(0xfff3a8, 0x2fa57c) },
  shopA: { build: house(0xaee3f5, 0xff7a3d, true) },
  shopB: { build: house(0xffc3a0, 0x8a5cd6, true) },
  church: {
    build: () =>
      windowRow(
        new Model()
          .box(8, 6, 13, 0xfff7e8, { at: [0, 3, -4] })
          .roof(9.4, 4.2, 14, 0x4d6fb8, { at: [0, 6, -4] })
          .box(4.2, 13, 4.2, 0xfff7e8, { at: [0, 6.5, 4] })
          .cone(3.5, 6.5, 0x4d6fb8, { at: [0, 16.2, 4], rot: [0, Math.PI / 4, 0] }, 4)
          .ball(0.35, 0xffd84d, { at: [0, 19.6, 4] })
          .cyl(1.2, 1.2, 0.2, DARK, { at: [0, 10.6, 6.1], rot: [Math.PI / 2, 0, 0] }, 20)
          .cyl(1.05, 1.05, 0.25, WHITE, { at: [0, 10.6, 6.12], rot: [Math.PI / 2, 0, 0] }, 20)
          .box(0.12, 0.8, 0.1, DARK, { at: [0, 10.9, 6.3] })
          .box(0.6, 0.12, 0.1, DARK, { at: [0.25, 10.6, 6.3] })
          .box(1.8, 3, 0.2, WOOD, { at: [0, 1.5, 6.12] }),
        [0],
        6,
        6.1
      ),
  },
  lamp: {
    build: () =>
      new Model()
        .cyl(0.08, 0.13, 4, 0x35506b, { at: [0, 2, 0] }, 7)
        .rod([0, 3.9, 0], [0, 4.1, 0.9], 0.06, 0x35506b)
        .ball(0.26, 0xfff2a8, { at: [0, 3.95, 0.95] }, 8)
        .ball(0.26, 0xff6fb5, { at: [0.25, 2.7, 0.15] }, 7)
        .ball(0.24, 0xffd84d, { at: [-0.25, 2.7, 0.15] }, 7)
        .ball(0.28, 0x4fae4a, { at: [0, 2.6, 0] }, 7),
  },
  bunting: {
    ink: 0.01,
    build: () => {
      const m = new Model();
      const cs = [0xff5a4d, 0xffd84d, 0x3fa9f5, 0x4fc36a, 0xff8ad1];
      for (const x of [-7, 7]) m.cyl(0.1, 0.12, 6.4, WHITE, { at: [x, 3.2, 0] }, 7);
      const y = (x: number) => 5 + 1.3 * (x / 7) ** 2;
      for (let i = 0; i < 14; i++) {
        const x = -6.5 + i;
        m.rod([x - 0.5, y(x - 0.5), 0], [x + 0.5, y(x + 0.5), 0], 0.018, DARK);
        m.cone(0.32, 0.65, cs[i % cs.length]!, { at: [x, y(x) - 0.33, 0], rot: [Math.PI, 0, 0], scale: [1, 1, 0.15] }, 4);
      }
      return m;
    },
  },
  roundTree: { build: roundTree(0x4fb84a, 0x6fd05a), motion: 'sway' },
  darkTree: { build: roundTree(0x2f9152, 0x45a85a), motion: 'sway' },
  orangeTree: { build: roundTree(0xf28a2e, 0xffb13d), motion: 'sway' },
  redTree: { build: roundTree(0xd9482f, 0xf0713a), motion: 'sway' },
  pine: { build: pine(0x2f8f5b, 0x3aa668), motion: 'sway' },
  snowPine: { build: pine(0x3b8f78, 0x4aa58a, true), motion: 'sway' },
  bush: {
    build: () =>
      new Model()
        .lump(0.75, 0x57b84e, { at: [0, 0.5, 0] })
        .lump(0.55, 0x74cf5c, { at: [0.7, 0.4, 0.15] })
        .lump(0.5, 0x4aa648, { at: [-0.65, 0.35, 0.1] }),
  },
  flowersPink: { build: tuft(0xff8ad1), ink: 0.008, shadow: false },
  flowersBlue: { build: tuft(0x7b9cff), ink: 0.008, shadow: false },
  flowersRed: { build: tuft(0xff5a4d), ink: 0.008, shadow: false },
  rock: { build: rock(0xa9b0bd) },
  redRock: { build: rock(0xd98656) },
  snowRock: { build: rock(0x9aa7b8, WHITE) },
  fence: {
    ink: 0.012,
    build: () => {
      const m = new Model();
      for (const x of [-2, 0]) m.box(0.16, 1.15, 0.16, WHITE, { at: [x, 0.5, 0] });
      for (const y of [0.45, 0.85]) m.box(4, 0.14, 0.08, WHITE, { at: [0, y, 0.08] });
      return m;
    },
  },
  cow: { build: cow },
  sheep: { build: sheep, motion: 'bob' },
  hay: {
    build: () =>
      new Model()
        .cyl(0.9, 0.9, 1.5, 0xf2cd5c, { at: [0, 0.85, 0], rot: [0, 0, Math.PI / 2] }, 16)
        .cyl(0.55, 0.55, 1.54, 0xdcae3e, { at: [0, 0.85, 0], rot: [0, 0, Math.PI / 2] }, 14),
  },
  barn: {
    build: () => {
      const m = new Model()
        .box(9, 5, 11, 0xd8432f, { at: [0, 2.5, 0] })
        .roof(9, 3.4, 11, 0xd8432f, { at: [0, 5, 0] })
        .box(6.1, 0.35, 12, 0x6a7384, { at: [-2.55, 6.85, 0], rot: [0, 0, 0.647] })
        .box(6.1, 0.35, 12, 0x6a7384, { at: [2.55, 6.85, 0], rot: [0, 0, -0.647] })
        .box(3.8, 3.8, 0.15, WHITE, { at: [0, 1.9, 5.52] })
        .box(3.4, 3.4, 0.2, 0xb93423, { at: [0, 1.8, 5.54] })
        .box(1.4, 1.4, 0.2, WHITE, { at: [0, 5.9, 5.52] })
        .cyl(1.9, 1.9, 9.5, 0xc9d3e0, { at: [7.4, 4.75, -1] }, 16)
        .ball(1.9, 0x8fa2ba, { at: [7.4, 9.5, -1] }, 14);
      for (const r of [0.79, -0.79]) m.box(0.22, 4.6, 0.24, WHITE, { at: [0, 1.85, 5.56], rot: [0, 0, r] });
      return m;
    },
  },
  windmill: {
    build: () =>
      new Model()
        .cyl(1.7, 2.8, 10, 0xfff7e8, { at: [0, 5, 0] }, 10)
        .cone(2.3, 2.6, 0xe5533d, { at: [0, 11.3, 0] }, 10)
        .box(1.4, 2.4, 0.4, WOOD, { at: [0, 1.2, 2.6] })
        .box(0.9, 1.1, 0.4, 0xbfe8ff, { at: [0, 6, 2.05] })
        .cyl(0.22, 0.22, 1.6, DARK, { at: [0, 9.6, 2], rot: [Math.PI / 2, 0, 0] }, 8),
  },
  blades: {
    motion: 'spin',
    build: () => {
      const m = new Model().ball(0.45, 0xe5533d, { at: [0, 0, 0.05] }, 8);
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        const at = (r: number, off: number): [number, number, number] => [
          Math.cos(a) * r - Math.sin(a) * off,
          Math.sin(a) * r + Math.cos(a) * off,
          0,
        ];
        m.box(6, 0.2, 0.15, WOOD, { at: at(3, 0), rot: [0, 0, a] });
        m.box(4.6, 1.1, 0.06, WHITE, { at: at(3.6, 0.65), rot: [0, 0, a] });
      }
      return m;
    },
  },
  castle: {
    build: () => {
      const m = new Model().box(16, 8, 12, 0xd9d3ea, { at: [0, 4, 0] });
      for (const [x, z] of [[-8, 6], [8, 6], [-8, -6], [8, -6]] as const) {
        m.cyl(2.3, 2.5, 13, 0xe8e2f5, { at: [x, 6.5, z] }, 12);
        m.cone(3, 5.5, 0x7a5cd6, { at: [x, 15.7, z] }, 12);
        m.box(1.6, 0.8, 0.08, 0xff5a4d, { at: [x + 0.8, 19, z] });
      }
      m.cyl(3, 3.2, 19, 0xe8e2f5, { at: [0, 9.5, -1] }, 12).cone(3.9, 7, 0x7a5cd6, { at: [0, 22.4, -1] }, 12);
      for (let i = 0; i < 6; i++) m.box(1.3, 1.1, 1, 0xd9d3ea, { at: [-5 + i * 2, 8.5, 5.5] });
      return m.box(3.6, 5, 0.4, WOOD, { at: [0, 2.5, 6.05] });
    },
  },
  cabin: {
    build: () => {
      const m = new Model();
      for (let i = 0; i < 6; i++) m.box(6, 0.62, 5, i % 2 ? 0xa8713f : 0xb98350, { at: [0, 0.31 + i * 0.6, 0] });
      m.roof(6, 2.6, 5, 0xa8713f, { at: [0, 3.6, 0] })
        .box(4.6, 0.3, 6.2, 0x3e7d5a, { at: [-1.75, 4.95, 0], rot: [0, 0, 0.72] })
        .box(4.6, 0.3, 6.2, 0x3e7d5a, { at: [1.75, 4.95, 0], rot: [0, 0, -0.72] })
        .box(0.8, 2, 0.8, 0x9aa2ae, { at: [1.6, 5.8, -1] })
        .box(1.1, 2, 0.15, 0xe5533d, { at: [0, 1, 2.55] });
      return windowRow(m, [-1.9, 1.9], 1.7, 2.52, 0xffe9a0);
    },
  },
  snowCabin: {
    build: () => {
      const m = new Model();
      for (let i = 0; i < 6; i++) m.box(6, 0.62, 5, i % 2 ? 0x9a6238 : 0xab7345, { at: [0, 0.31 + i * 0.6, 0] });
      m.roof(6, 2.6, 5, 0x9a6238, { at: [0, 3.6, 0] })
        .box(4.7, 0.6, 6.4, WHITE, { at: [-1.75, 5.05, 0], rot: [0, 0, 0.72] })
        .box(4.7, 0.6, 6.4, WHITE, { at: [1.75, 5.05, 0], rot: [0, 0, -0.72] })
        .box(0.8, 2, 0.8, 0x9aa2ae, { at: [1.6, 6, -1] })
        .box(1.1, 2, 0.15, 0xe5533d, { at: [0, 1, 2.55] });
      return windowRow(m, [-1.9, 1.9], 1.7, 2.52, 0xffe9a0);
    },
  },
  snowman: {
    build: () =>
      new Model()
        .ball(0.75, WHITE, { at: [0, 0.65, 0] })
        .ball(0.52, WHITE, { at: [0, 1.65, 0] })
        .ball(0.38, WHITE, { at: [0, 2.4, 0] })
        .cone(0.08, 0.5, 0xff8a1f, { at: [0, 2.4, 0.55], rot: [Math.PI / 2, 0, 0] }, 6)
        .ball(0.05, DARK, { at: [-0.13, 2.52, 0.34] }, 6)
        .ball(0.05, DARK, { at: [0.13, 2.52, 0.34] }, 6)
        .ring(0.4, 0.1, 0xe5533d, { at: [0, 2.08, 0], rot: [Math.PI / 2, 0, 0] }, 14)
        .cyl(0.5, 0.5, 0.07, DARK, { at: [0, 2.7, 0] }, 12)
        .cyl(0.32, 0.32, 0.5, DARK, { at: [0, 2.95, 0] }, 12)
        .rod([0.45, 1.8, 0], [1.15, 2.3, 0.1], 0.04, WOOD)
        .rod([-0.45, 1.8, 0], [-1.15, 2.3, 0.1], 0.04, WOOD),
  },
  cactus: {
    build: () =>
      new Model()
        .capsule(0.42, 2.8, 0x3fa865, { at: [0, 1.7, 0] })
        .capsule(0.26, 0.8, 0x4cba72, { at: [1.05, 2.3, 0] })
        .capsule(0.26, 0.9, 0x4cba72, { at: [-1.0, 1.9, 0] })
        .rod([0, 1.7, 0], [1.05, 1.8, 0], 0.22, 0x3fa865)
        .rod([0, 1.35, 0], [-1.0, 1.4, 0], 0.22, 0x3fa865)
        .ball(0.2, 0xff6fb5, { at: [0, 3.55, 0] }, 7)
        .ball(0.14, 0xff6fb5, { at: [1.05, 3.02, 0] }, 7),
  },
  mesa: {
    build: () =>
      new Model()
        .cyl(9, 11.5, 7, 0xd87f4e, { at: [0, 3, 0] }, 11)
        .cyl(8.3, 8.9, 5, 0xeb9d66, { at: [0, 9, 0] }, 11)
        .cyl(7.4, 8.2, 5, 0xd87f4e, { at: [0, 14, 0] }, 11)
        .cyl(7.6, 7.6, 1, 0xf5b77f, { at: [0, 17, 0] }, 11),
  },
  sailboat: {
    motion: 'bob',
    build: () =>
      new Model()
        .box(1.7, 0.9, 4.4, WHITE, { at: [0, 0.35, 0] })
        .cone(0.85, 1.7, WHITE, { at: [0, 0.35, 3.0], rot: [Math.PI / 2, Math.PI / 4, 0], scale: [1.4, 1, 0.75] }, 4)
        .box(1.76, 0.25, 4.45, 0xe5533d, { at: [0, 0.55, 0] })
        .cyl(0.07, 0.07, 6.4, WOOD, { at: [0, 3.8, 0.4] }, 6)
        .add(sail(), 0xff7a3d, { at: [0, 1.2, 0.2] })
        .add(sail(), 0xfff3a8, { at: [0, 1.2, 0.6], rot: [0, Math.PI, 0], scale: [1, 0.85, 0.7] }),
  },
  lighthouse: {
    build: () => {
      const m = new Model().lump(5, 0xa9b0bd, { at: [0, -0.6, 0], scale: [1.2, 0.5, 1.2] });
      for (let i = 0; i < 5; i++) {
        m.cyl(1.75 - i * 0.14, 1.89 - i * 0.14, 2.6, i % 2 ? WHITE : 0xe5533d, { at: [0, 2.6 + i * 2.6, 0] }, 14);
      }
      return m
        .cyl(1.7, 1.7, 0.3, DARK, { at: [0, 14.5, 0] }, 14)
        .cyl(0.95, 0.95, 1.7, 0xfff2a8, { at: [0, 15.4, 0] }, 12)
        .cone(1.5, 1.5, 0xe5533d, { at: [0, 17, 0] }, 14);
    },
  },
  pumpkin: {
    build: () =>
      new Model()
        .ball(0.5, 0xff8a1f, { at: [0, 0.4, 0], scale: [1.15, 0.85, 1.15] })
        .cyl(0.05, 0.08, 0.25, 0x4a9645, { at: [0, 0.9, 0] }, 6),
  },
  fanA: { build: fan(0xff5a4d, 0xf6c7a0, 0x6b3e23), motion: 'hop', ink: 0.018 },
  fanB: { build: fan(0xffd84d, 0x8d5a3b, 0x2a2738), motion: 'hop', ink: 0.018 },
  fanC: { build: fan(0x4fc36a, 0xffd9b8, 0xf0a63c), motion: 'hop', ink: 0.018 },
  fanD: { build: fan(0x9b5cff, 0xd99b6c, 0x3b2a20), motion: 'hop', ink: 0.018 },
} satisfies Record<string, PropDef>;


/** Triangle sail in the yz plane, slightly thick. */
function sail() {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.lineTo(-2.3, 0);
  s.lineTo(0, 5);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: false });
  g.rotateY(-Math.PI / 2);
  return g;
}

export type PropId = keyof typeof PROPS;
export const propDef = (id: PropId): PropDef => PROPS[id];
