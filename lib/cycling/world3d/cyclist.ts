/** A cartoon cyclist: big helmet, chunky limbs, legs that really follow the pedals. */
import * as THREE from 'three';
import { colorCss, RIDER_COLORS } from './colors';
import { Model, type ToonKit } from './toon';

const SKINS = [0xf6c7a0, 0xd99b6c, 0x8d5a3b, 0xffd9b8];
const WHEEL_R = 0.35;
const CRANK_R = 0.17;
const BB = new THREE.Vector3(0, 0.3, 0.05);
const HIP = new THREE.Vector3(0, 1.0, 0.24);
const SHOULDER = new THREE.Vector3(0, 1.42, -0.17);
const HAND = new THREE.Vector3(0.21, 1.0, -0.52);
const THIGH = 0.46;
const SHIN = 0.47;
const UPPER = 0.29;
const FORE = 0.3;
const INK = 0.014;
const UP = new THREE.Vector3(0, 1, 0);
const DARK = 0x2a2738;

/** Middle joint of a two-bone limb, bending towards `pole`. */
function joint(a: THREE.Vector3, b: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3) {
  const ab = b.clone().sub(a);
  const d = Math.min(ab.length(), (l1 + l2) * 0.999);
  ab.normalize();
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const out = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const bend = pole.clone().addScaledVector(ab, -pole.dot(ab)).normalize();
  return a.clone().addScaledVector(ab, along).addScaledVector(bend, out);
}

export class Cyclist {
  readonly root = new THREE.Group();
  private lean = new THREE.Group();
  private upper = new THREE.Group();
  private wheels: THREE.Object3D[] = [];
  private crank: THREE.Object3D;
  private limbs: Record<string, THREE.Object3D> = {};
  private geos: THREE.BufferGeometry[] = [];
  private tag: THREE.Sprite | null = null;
  private tagKey = '';
  private pedal = Math.random() * 6;
  private roll = 0;

  constructor(
    private kit: ToonKit,
    readonly color: number,
    skin = 0
  ) {
    const c = RIDER_COLORS[color] ?? RIDER_COLORS[0];
    const flesh = SKINS[skin % SKINS.length]!;
    this.root.add(this.lean);

    // Bike
    const seat: [number, number, number] = [0, 0.86, 0.26];
    const bb = BB.toArray() as [number, number, number];
    const bike = new Model()
      .rod(bb, seat, 0.032, c.hex)
      .rod(bb, [0, 0.72, -0.4], 0.04, c.hex)
      .rod([0, 0.8, 0.25], [0, 0.84, -0.36], 0.032, c.hex)
      .rod([0.05, WHEEL_R, 0.5], [0.03, 0.74, 0.24], 0.018, c.trim)
      .rod([-0.05, WHEEL_R, 0.5], [-0.03, 0.74, 0.24], 0.018, c.trim)
      .rod([0.05, WHEEL_R, 0.5], bb, 0.02, c.hex)
      .rod([-0.05, WHEEL_R, 0.5], bb, 0.02, c.hex)
      .rod([0.05, WHEEL_R, -0.54], [0.03, 0.72, -0.4], 0.022, c.trim)
      .rod([-0.05, WHEEL_R, -0.54], [-0.03, 0.72, -0.4], 0.022, c.trim)
      .rod([0, 0.7, -0.41], [0, 0.96, -0.36], 0.036, c.hex)
      .rod(seat, [0, 0.94, 0.28], 0.022, DARK)
      .box(0.13, 0.05, 0.27, DARK, { at: [0, 0.95, 0.26] })
      .rod([0, 0.95, -0.36], [0, 0.97, -0.46], 0.025, DARK)
      .rod([-0.21, 0.97, -0.46], [0.21, 0.97, -0.46], 0.022, DARK);
    for (const x of [-0.21, 0.21]) {
      bike
        .rod([x, 0.97, -0.46], [x, 0.98, -0.57], 0.026, DARK)
        .rod([x, 0.97, -0.57], [x, 0.82, -0.56], 0.022, c.trim)
        .rod([x, 0.82, -0.56], [x, 0.8, -0.44], 0.022, c.trim);
    }
    bike.cyl(0.035, 0.035, 0.17, 0x9be0ff, { at: [0, 0.55, -0.16], rot: [-0.95, 0, 0] });
    this.lean.add(this.mesh(bike));

    // Wheels
    const wheel = () => {
      const m = new Model()
        .ring(WHEEL_R - 0.03, 0.03, DARK, { rot: [0, Math.PI / 2, 0] })
        .ring(WHEEL_R - 0.065, 0.014, c.trim, { rot: [0, Math.PI / 2, 0] })
        .cyl(0.035, 0.035, 0.1, 0xc8ccd8, { rot: [0, 0, Math.PI / 2] }, 8);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI;
        const y = Math.cos(a) * 0.29;
        const z = Math.sin(a) * 0.29;
        m.rod([0, -y, -z], [0, y, z], 0.007, 0xe8ebf5);
      }
      return m;
    };
    for (const z of [0.5, -0.54]) {
      const w = this.mesh(wheel(), 0.008);
      w.position.set(0, WHEEL_R, z);
      this.wheels.push(w);
      this.lean.add(w);
    }

    // Cranks
    this.crank = this.mesh(
      new Model()
        .ring(0.085, 0.014, 0xc8ccd8, { at: [0.06, 0, 0], rot: [0, Math.PI / 2, 0] }, 18)
        .rod([0.09, 0, 0], [0.09, -CRANK_R, 0], 0.018, 0xc8ccd8)
        .rod([-0.09, 0, 0], [-0.09, CRANK_R, 0], 0.018, 0xc8ccd8),
      0.008
    );
    this.crank.position.copy(BB);
    this.lean.add(this.crank);

    // Body: pivots at the hips
    this.upper.position.copy(HIP);
    this.lean.add(this.upper);
    const v = SHOULDER.clone().sub(HIP);
    const tilt = Math.atan2(v.z, v.y);
    const mid = v.clone().multiplyScalar(0.5);
    const H: [number, number, number] = [0, v.y + 0.3, v.z - 0.1];
    const body = new Model()
      .capsule(0.165, 0.34, c.hex, { at: [0, mid.y, mid.z], rot: [tilt, 0, 0], scale: [1.12, 1, 0.92] })
      .cyl(0.187, 0.187, 0.08, c.trim, { at: [0, mid.y, mid.z], rot: [tilt, 0, 0], scale: [1.05, 1, 0.92] }, 14)
      .ball(0.17, DARK, { at: [0, -0.02, 0.02], scale: [1.08, 0.85, 1] })
      .box(0.2, 0.12, 0.05, c.trim, { at: [0, mid.y - 0.02, mid.z + 0.17], rot: [tilt, 0, 0] })
      .cyl(0.06, 0.07, 0.12, flesh, { at: [0, v.y + 0.1, v.z - 0.04], rot: [-0.5, 0, 0] })
      .ball(0.185, flesh, { at: H }, 16)
      .ball(0.035, flesh, { at: [0, H[1] - 0.02, H[2] - 0.19] })
      .ball(0.045, flesh, { at: [0.18, H[1] - 0.03, H[2] + 0.01] })
      .ball(0.045, flesh, { at: [-0.18, H[1] - 0.03, H[2] + 0.01] })
      .box(0.3, 0.075, 0.07, DARK, { at: [0, H[1] + 0.035, H[2] - 0.155] })
      .box(0.11, 0.022, 0.03, 0xffffff, { at: [0, H[1] - 0.09, H[2] - 0.165] });
    body.add(
      new THREE.SphereGeometry(0.225, 18, 9, 0, Math.PI * 2, 0, Math.PI * 0.52),
      c.hex,
      { at: [0, H[1] + 0.045, H[2] + 0.02], rot: [0.08, 0, 0], scale: [0.95, 1, 1.18] }
    );
    for (const x of [-0.09, 0, 0.09]) {
      body.box(0.035, 0.03, 0.3, c.trim, {
        at: [x, H[1] + 0.255 - Math.abs(x) * 0.35, H[2] + 0.03],
      });
    }
    this.upper.add(this.mesh(body));

    // Limbs: unit pieces hanging along +y from their origin
    for (const side of ['L', 'R']) {
      this.limb(`thigh${side}`, new Model()
        .capsule(0.088, THIGH - 0.1, DARK, { at: [0, THIGH / 2, 0] }));
      this.limb(`shin${side}`, new Model()
        .capsule(0.062, SHIN - 0.1, flesh, { at: [0, SHIN / 2, 0] })
        .cyl(0.066, 0.06, 0.13, 0xffffff, { at: [0, SHIN - 0.08, 0] })
        );
      this.limb(`shoe${side}`, new Model()
        .capsule(0.055, 0.15, c.trim === DARK ? 0xffffff : c.trim, { rot: [Math.PI / 2, 0, 0], at: [0, 0.03, -0.03] })
        .box(0.1, 0.03, 0.11, DARK, { at: [0, -0.035, 0] }));
      this.limb(`arm${side}`, new Model()
        .capsule(0.062, UPPER - 0.08, c.hex, { at: [0, UPPER / 2, 0] }));
      this.limb(`fore${side}`, new Model()
        .capsule(0.046, FORE - 0.08, flesh, { at: [0, FORE / 2, 0] })
        .ball(0.062, DARK, { at: [0, FORE, 0] }));
    }
    this.pose(0, 0, 0);
  }

  private mesh(m: Model, ink = INK) {
    const g = m.build();
    this.geos.push(g);
    const o = new THREE.Mesh(g, this.kit.paint());
    o.castShadow = true;
    o.add(new THREE.Mesh(g, this.kit.ink(ink)));
    return o;
  }

  private limb(name: string, m: Model) {
    const o = this.mesh(m);
    this.limbs[name] = o;
    this.lean.add(o);
  }

  private span(name: string, a: THREE.Vector3, b: THREE.Vector3) {
    const o = this.limbs[name]!;
    o.position.copy(a);
    o.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
  }

  /**
   * @param metres distance rolled this frame
   * @param cadence rpm
   * @param bank lean into the bend, radians
   */
  update(dt: number, metres: number, cadence: number, bank: number) {
    this.roll -= metres / WHEEL_R;
    this.pedal -= ((cadence * Math.PI * 2) / 60) * dt;
    this.pose(cadence, bank, dt);
  }

  private pose(cadence: number, bank: number, dt: number) {
    for (const w of this.wheels) w.rotation.x = this.roll;
    this.crank.rotation.x = this.pedal;
    const work = Math.min(1, cadence / 90);
    const sway = Math.sin(this.pedal) * 0.05 * work;
    this.lean.rotation.z += (bank - this.lean.rotation.z) * Math.min(1, dt * 5);
    this.upper.rotation.z = sway;
    this.upper.position.y = HIP.y + Math.abs(Math.cos(this.pedal)) * 0.012 * work;
    this.upper.updateMatrix();

    for (const [side, sx] of [['L', -1], ['R', 1]] as const) {
      const a = this.pedal + (sx > 0 ? 0 : Math.PI);
      const foot = new THREE.Vector3(
        0.13 * sx,
        BB.y - Math.cos(a) * CRANK_R,
        BB.z - Math.sin(a) * CRANK_R
      );
      const ankle = foot.clone().add(new THREE.Vector3(0, 0.08, 0.04));
      const hip = new THREE.Vector3(0.1 * sx, HIP.y - 0.02, HIP.z);
      const knee = joint(hip, ankle, THIGH, SHIN, new THREE.Vector3(0.12 * sx, 0.2, -1));
      this.span(`thigh${side}`, hip, knee);
      this.span(`shin${side}`, knee, ankle);
      const shoe = this.limbs[`shoe${side}`]!;
      shoe.position.copy(foot).y += 0.05;
      shoe.rotation.x = -0.18 + Math.sin(a) * 0.18;

      const shoulder = SHOULDER.clone().sub(HIP);
      shoulder.x = 0.19 * sx;
      shoulder.applyMatrix4(this.upper.matrix);
      const hand = new THREE.Vector3(HAND.x * sx, HAND.y, HAND.z);
      const elbow = joint(shoulder, hand, UPPER, FORE, new THREE.Vector3(0.7 * sx, -0.5, 0.3));
      this.span(`arm${side}`, shoulder, elbow);
      this.span(`fore${side}`, elbow, hand);
    }
  }

  /** Hide the rider but keep the bike and arms, for the handlebar camera. */
  setBodyVisible(v: boolean) {
    this.upper.visible = v;
    for (const [k, o] of Object.entries(this.limbs)) o.visible = v || /^(fore|arm)/.test(k);
  }

  setTag(text: string | null) {
    const key = text ?? '';
    if (key === this.tagKey) return;
    this.tagKey = key;
    if (this.tag) {
      this.root.remove(this.tag);
      this.tag.material.map?.dispose();
      this.tag.material.dispose();
      this.tag = null;
    }
    if (!text) return;
    const cv = document.createElement('canvas');
    const g = cv.getContext('2d')!;
    const font = '700 44px "DM Sans", system-ui, sans-serif';
    g.font = font;
    const w = Math.ceil(g.measureText(text).width) + 48;
    cv.width = w;
    cv.height = 72;
    g.font = font;
    g.fillStyle = 'rgba(30,27,42,0.86)';
    g.beginPath();
    g.roundRect(0, 0, w, 72, 24);
    g.fill();
    g.fillStyle = colorCss(this.color);
    g.fillRect(22, 60, w - 44, 5);
    g.fillStyle = '#fff';
    g.textBaseline = 'middle';
    g.fillText(text, 24, 33);
    const map = new THREE.CanvasTexture(cv);
    map.colorSpace = THREE.SRGBColorSpace;
    // Constant size on screen, so friends up the road stay readable.
    this.tag = new THREE.Sprite(
      new THREE.SpriteMaterial({ map, sizeAttenuation: false, depthTest: false, fog: false })
    );
    this.tag.renderOrder = 10;
    this.tag.scale.set((0.055 * w) / 72, 0.055, 1);
    this.tag.position.y = 2.2;
    this.root.add(this.tag);
  }

  dispose() {
    this.setTag(null);
    this.root.removeFromParent();
    this.geos.forEach((g) => g.dispose());
  }
}
