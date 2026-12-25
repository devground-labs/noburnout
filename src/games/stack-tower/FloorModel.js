import * as THREE from 'three';

// Procedural buildings for Stack Tower. Every floor is baked into two meshes (matte walls and glass)
// with vertex colours, so a tall tower stays cheap to draw.

export const FLOOR_H = 3.2;
const SLAB = 0.4;

const colorCache = new Map();
const rgb = hex => {
  if (!colorCache.has(hex)) colorCache.set(hex, new THREE.Color(hex));
  return colorCache.get(hex);
};

// Repeatable pseudo-random value in 0..1, so a floor looks the same each time it is rebuilt
export const rand = n => {
  const v = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
};

const FACES = [
  { n: [0, 0, 1], v: [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]] },
  { n: [1, 0, 0], v: [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]] },
  { n: [0, 0, -1], v: [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]] },
  { n: [-1, 0, 0], v: [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]] },
  { n: [0, 1, 0], v: [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]] },
  { n: [0, -1, 0], v: [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]] }
];

/** Collects coloured boxes and turns them into one geometry. */
export class BoxBatch {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.col = [];
    this.idx = [];
  }

  /** A box centred on (x, z) that starts at height y. `top` optionally shades it towards a second colour. */
  box(x, y, z, sx, sy, sz, color, top = color) {
    if (sx <= 0 || sy <= 0 || sz <= 0) return;
    const lo = rgb(color);
    const hi = rgb(top);
    for (const f of FACES) {
      const base = this.pos.length / 3;
      for (const [a, b, c] of f.v) {
        this.pos.push(x + (a * sx) / 2, y + ((b + 1) * sy) / 2, z + (c * sz) / 2);
        this.nor.push(...f.n);
        const k = b > 0 ? hi : lo;
        this.col.push(k.r, k.g, k.b);
      }
      this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    return g;
  }
}

const GLASS = ['#1d4257', '#6fb3c8'];
const GLASS_ALT = ['#24506a', '#8cc8d6'];
const LIT = ['#ffb84d', '#ffe3a3'];
const LEAF = ['#3f7d4e', '#5a9a55', '#2f6a49'];

// The tower changes architect every few floors
const ZONE = 5;
const STYLES = [
  { kind: 'brick', wall: '#b5523c', trim: '#f3e3cb', slab: '#ead7bb', bay: 2.5 },
  { kind: 'balcony', wall: '#f2e6d3', trim: '#ffffff', slab: '#fbf5ea', bay: 3.3, accent: '#d9775a' },
  { kind: 'glass', wall: '#2f5d6b', trim: '#e8eef0', slab: '#dfe7e8', bay: 1.65 },
  { kind: 'garden', wall: '#a9713f', trim: '#e9d3ad', slab: '#f0e6d2', bay: 3.3 },
  { kind: 'deco', wall: '#1f6f73', trim: '#f0c766', slab: '#f3e2b8', bay: 2 }
];
export const styleFor = level => STYLES[Math.floor(Math.max(0, level - 1) / ZONE) % STYLES.length];

/**
 * Draws one storey, w by d, with its base at height y.
 * Everything stays inside the w by d footprint, so what you see is exactly what you can land on.
 */
export function addFloor(solid, glass, { x = 0, y = 0, z = 0, w, d, level = 0, style = styleFor(level), night = 0, shop = false }) {
  const small = Math.min(w, d);
  const inset = Math.min(style.kind === 'balcony' || style.kind === 'garden' ? 1 : 0.4, small * 0.16);
  const wallH = FLOOR_H - SLAB;

  // Floor plate with a shadow gap under it, then the wall core
  solid.box(x, y, z, w - inset * 0.7, 0.12, d - inset * 0.7, style.wall);
  solid.box(x, y + 0.12, z, w - inset * 2, wallH - 0.12, d - inset * 2, style.wall);
  solid.box(x, y + wallH, z, w, SLAB, d, style.slab);

  for (let f = 0; f < 4; f++) {
    const alongX = f % 2 === 0;
    const len = alongX ? w : d;
    const half = (alongX ? d : w) / 2;
    const sign = f < 2 ? 1 : -1;
    // u runs along the face, `out` is the distance from the footprint edge (negative is inwards)
    const put = (batch, u, h, out, su, sh, so, c, top) => {
      const o = sign * (half + out);
      if (alongX) batch.box(x + u, y + h, z + o, su, sh, so, c, top);
      else batch.box(x + o, y + h, z + u, so, sh, su, c, top);
    };

    const run = len - inset * 2;
    const n = Math.max(1, Math.round(run / style.bay));
    const bay = run / n;
    const wall = -inset;

    for (let i = 0; i < n; i++) {
      const u = -run / 2 + bay * (i + 0.5);
      const r = rand(level * 37 + i * 7 + f * 101 + x * 3 + z);
      const lit = r < 0.14 + night * 0.5;
      const [g0, g1] = lit ? LIT : r > 0.7 ? GLASS_ALT : GLASS;

      if (shop) {
        put(glass, u, 0.35, wall, bay * 0.8, 1.7, 0.16, ...LIT);
        put(solid, u, 0.1, wall, bay * 0.86, 0.25, 0.3, '#3d2b2b');
        const stripes = 6;
        for (let s = 0; s < stripes; s++) {
          put(solid, u + (s - (stripes - 1) / 2) * ((bay * 0.88) / stripes), 2.05, wall + 0.16, (bay * 0.88) / stripes, 0.42, 0.42,
            s % 2 ? '#fff6e6' : ['#cf4a3a', '#2d7f86', '#e0a02e'][(i + f) % 3]);
        }
      } else if (style.kind === 'brick') {
        const ww = bay * 0.5;
        put(solid, u, 0.62, wall, ww + 0.34, 1.76, 0.12, style.trim);
        put(glass, u, 0.76, wall + 0.02, ww, 1.48, 0.14, g0, g1);
        put(solid, u, 0.76, wall + 0.05, 0.07, 1.48, 0.14, style.trim);
        put(solid, u, 1.5, wall + 0.05, ww, 0.07, 0.14, style.trim);
        put(solid, u, 0.5, wall + 0.12, ww + 0.5, 0.14, 0.34, style.slab);
        if (r > 0.45 && r < 0.75) {
          put(solid, u, 0.64, wall + 0.17, ww, 0.24, 0.24, LEAF[i % 3]);
          put(solid, u + ww * 0.2, 0.84, wall + 0.17, 0.2, 0.1, 0.2, '#ff8fa3');
        }
      } else if (style.kind === 'balcony') {
        const ww = bay * 0.72;
        put(glass, u, 0.14, wall, ww, 2.2, 0.12, g0, g1);
        put(solid, u, 0.14, wall + 0.03, 0.09, 2.2, 0.14, style.trim);
        // plate, glass balustrade and handrail
        put(solid, u, 0, wall + inset / 2, bay * 0.92, 0.16, inset - 0.02, style.trim);
        put(solid, u, 0.16, -0.09, bay * 0.92, 0.62, 0.08, (i + level) % 2 ? style.accent : '#f7efe2');
        put(solid, u, 0.84, -0.09, bay * 0.92, 0.09, 0.12, '#5b4338');
        put(solid, u + bay * 0.5, 0.12, wall + inset / 2, 0.12, wallH - 0.12, inset - 0.04, style.wall);
        if (r > 0.5) {
          put(solid, u - bay * 0.3, 0.16, wall + inset * 0.45, 0.36, 0.4, 0.36, '#c46a45');
          put(solid, u - bay * 0.3, 0.56, wall + inset * 0.45, 0.56, 0.75, 0.5, LEAF[i % 3]);
        }
      } else if (style.kind === 'glass') {
        put(glass, u, 0.12, wall + 0.06, bay, 2.62, 0.14, g0, g1);
        put(solid, u - bay / 2, 0.12, wall + 0.16, 0.09, 2.68, 0.3, style.trim);
        put(solid, u, 0.78, wall + 0.1, bay, 0.06, 0.14, style.trim);
      } else if (style.kind === 'garden') {
        put(glass, u, 0.14, wall, bay * 0.56, 2.25, 0.12, g0, g1);
        for (let s = 0; s < 3; s++) put(solid, u + bay * (0.35 + s * 0.1), 0.12, wall + 0.08, 0.13, wallH - 0.12, 0.16, s % 2 ? '#8a5a31' : '#bf8650');
        put(solid, u, 0, -inset * 0.28, bay, 0.52, inset * 0.52, style.trim);
        for (let s = 0; s < 4; s++) {
          const k = rand(level * 11 + i * 5 + s * 3 + f);
          put(solid, u + bay * (s / 4 - 0.375), 0.52, -inset * 0.28, bay * 0.24, 0.22 + k * 0.6, inset * 0.44, LEAF[Math.floor(k * 3)]);
          if (k > 0.55) put(solid, u + bay * (s / 4 - 0.375), 0.1, -0.03, bay * 0.13, 0.46, 0.05, LEAF[s % 3]);
        }
      } else {
        const ww = bay * 0.5;
        put(glass, u, 0.4, wall + 0.02, ww, 2.05, 0.12, g0, g1);
        put(solid, u, 1.28, wall + 0.05, ww, 0.26, 0.12, style.trim);
        put(solid, u - bay / 2, 0.05, wall + 0.14, bay * 0.22, wallH - 0.05, 0.28, '#2b8a8a');
        put(solid, u - bay / 2, 0.05, wall + 0.3, bay * 0.08, wallH - 0.05, 0.1, style.trim);
      }
    }
  }
  // Solid corners tie the facades together
  const cs = Math.min(0.55, inset + 0.12);
  if (style.kind !== 'glass') {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      solid.box(x + sx * (w / 2 - inset / 2 - 0.06), y, z + sz * (d / 2 - inset / 2 - 0.06), cs, wallH, cs, style.kind === 'brick' ? '#a34632' : style.trim);
    }
  }
}

/** The street the tower stands on: podium, roads, trees, lamps and the neighbourhood around it. */
export function addCity(solid, glass, size, podium) {
  const y0 = -podium * FLOOR_H;
  for (let i = 0; i < podium; i++) {
    addFloor(solid, glass, { y: y0 + i * FLOOR_H, w: size, d: size, level: -i, style: STYLES[0], shop: i === 0 });
  }

  solid.box(0, y0 - 1, 0, 3000, 1, 3000, '#8f9a8c');
  const pitch = 26;
  const road = 8;
  for (let k = -4; k <= 4; k++) {
    const c = (k + 0.5) * pitch;
    solid.box(c, y0, 0, road, 0.05, 260, '#565a66');
    solid.box(0, y0 + 0.01, c, 260, 0.05, road, '#565a66');
    for (let j = -22; j <= 22; j++) {
      solid.box(c, y0 + 0.07, j * 5.6, 0.22, 0.02, 2.2, '#f2ead6');
      solid.box(j * 5.6, y0 + 0.07, c, 2.2, 0.02, 0.22, '#f2ead6');
    }
  }

  const tree = (x, z, s) => {
    const c = LEAF[Math.floor(rand(x * 3 + z) * 3)];
    solid.box(x, y0, z, 0.3 * s, 1.3 * s, 0.3 * s, '#6d4a34');
    solid.box(x, y0 + 1.1 * s, z, 1.7 * s, 1.2 * s, 1.7 * s, c, '#6fae5f');
    solid.box(x, y0 + 2.2 * s, z, 1.1 * s, 0.8 * s, 1.1 * s, c, '#86c06b');
  };

  const cream = ['#e6cfae', '#d99b78', '#c9d3cf', '#e8dcc7', '#b86f58', '#9fb3b0', '#dcb77e'];
  for (let i = -4; i <= 4; i++) {
    for (let j = -4; j <= 4; j++) {
      const cx = i * pitch;
      const cz = j * pitch;
      const span = pitch - road;
      solid.box(cx, y0, cz, span, 0.18, span, '#cfc8ba');
      if (!i && !j) continue;
      const near = i + j > 0; // towards the camera: keep it low so it never hides the tower
      if (near && rand(i * 5 + j * 11) < 0.45) {
        solid.box(cx, y0 + 0.18, cz, span - 2, 0.08, span - 2, '#7fa765');
        for (let t = 0; t < 9; t++) tree(cx + (rand(t + i * 9) - 0.5) * 13, cz + (rand(t * 3 + j * 7 + 2) - 0.5) * 13, 1 + rand(t) * 0.8);
        continue;
      }
      for (const [qx, qz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const s = i * 17 + j * 29 + qx * 3 + qz * 5;
        const bw = 6 + rand(s) * 1.6;
        const bd = 6 + rand(s + 1) * 1.6;
        const storeys = near ? 1 + Math.floor(rand(s + 2) * 2) : 2 + Math.floor(rand(s + 2) * 6);
        const bx = cx + qx * 4.4;
        const bz = cz + qz * 4.4;
        const h = storeys * 2.6;
        const wall = cream[Math.floor(rand(s + 3) * cream.length)];
        solid.box(bx, y0, bz, bw, h, bd, wall);
        solid.box(bx, y0 + h, bz, bw + 0.3, 0.35, bd + 0.3, '#f3eadb');
        solid.box(bx + 1, y0 + h + 0.35, bz - 1, 1.6, 0.9, 1.6, '#a7a49c');
        for (let l = 0; l < storeys; l++) {
          for (let b = -1; b <= 1; b++) {
            const c = rand(s + l * 5 + b) < 0.25 ? LIT : GLASS;
            glass.box(bx + b * bw * 0.29, y0 + l * 2.6 + 0.8, bz + bd / 2, bw * 0.17, 1.2, 0.1, ...c);
            glass.box(bx + bw / 2, y0 + l * 2.6 + 0.8, bz + b * bd * 0.29, 0.1, 1.2, bd * 0.17, ...c);
          }
        }
      }
    }
  }

  // Pavement furniture and traffic by the tower
  const e = pitch / 2 - road / 2 - 1;
  for (const t of [-7, -2.4, 2.4, 7]) {
    tree(t, e, 0.95);
    tree(e, t, 0.95);
  }
  for (const [lx, lz] of [[e, e], [-e, e], [e, -e]]) {
    solid.box(lx, y0, lz, 0.18, 3.6, 0.18, '#2f3440');
    glass.box(lx, y0 + 3.6, lz, 0.5, 0.5, 0.5, ...LIT);
  }
  const car = (x, z, alongX, c) => {
    const [a, b] = alongX ? [3.4, 1.6] : [1.6, 3.4];
    solid.box(x, y0 + 0.1, z, a * 0.96, 0.35, b * 0.96, '#23262e');
    solid.box(x, y0 + 0.4, z, a, 0.6, b, c);
    glass.box(x, y0 + 1, z, a * 0.62, 0.5, b * 0.62 + 0.3, ...GLASS);
    solid.box(x, y0 + 1.5, z, a * 0.56, 0.1, b * 0.56 + 0.3, c);
  };
  const r = pitch / 2;
  car(-5, r + 1.8, true, '#e0a02e');
  car(6, r - 1.8, true, '#cf4a3a');
  car(r + 1.8, -3, false, '#f4efe6');
  car(r - 1.8, 7, false, '#2d7f86');
  car(-18, r + 1.8, true, '#f4efe6');
}
