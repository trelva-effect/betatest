/* Trelva website – the bodies of the 3D scene. They are built from outlines with rounded edges and can be cut into
   slices, the way the plugin cuts sound. Sizes of the plugin window are in its own points (1152 x 648). */
(function () {
  'use strict';
  const PI = Math.PI,
    SIZE = 10; // numbers per corner: position 3, normal 3, place in the picture 2, tone, sound (1: cut across x, 2: cut across y, 3: outer wall)

  /* ---- outlines: points [x, y] with y upwards, the material is on the left-hand side of the line */

  // x, y is the upper left corner, counted downwards as in the window
  function rounded(x, y, w, h, r, n = 5) {
    const p = [],
      corner = (cx, cy, a) => {
        for (let i = 0; i <= n; i++) p.push([cx + Math.cos(a + (PI / 2) * (i / n)) * r, cy + Math.sin(a + (PI / 2) * (i / n)) * r]);
      };
    corner(x + w - r, -y - h + r, -PI / 2);
    corner(x + w - r, -y - r, 0);
    corner(x + r, -y - r, PI / 2);
    corner(x + r, -y - h + r, PI);
    return p;
  }
  function chamfered(x, y, w, h, c) {
    const r = x + w,
      t = -y,
      b = -y - h;
    return [
      [x + c, b],
      [r - c, b],
      [r, b + c],
      [r, t - c],
      [r - c, t],
      [x + c, t],
      [x, t - c],
      [x, b + c],
    ];
  }
  function disc(x, y, r, n = 44) {
    return Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * 2 * PI) * r, -y + Math.sin((i / n) * 2 * PI) * r]);
  }

  /* ---- bodies: lists of loose triangles */

  class Body {
    constructor(data = []) {
      this.data = data;
      this.parts = []; // for the shadows
    }

    // Pulls outlines up along a profile and closes the top. Each step of the profile is [inset, height, slope, tone]:
    // slope 0 is a wall, 1 faces upwards. "skin" and "wall" say how far inside the outline the picture is read there.
    // With "sound", the lowest wall shows a waveform instead of a picture; the number is the width of its bars.
    loft(lines, profile, { skin = 0, wall = skin, sound = 0 } = {}) {
      const D = this.data;
      const rings = lines.map((p) => {
        const n = p.length;
        const edge = p.map((a, i) => {
          const b = p[(i + 1) % n],
            l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
          return [(b[1] - a[1]) / l, (a[0] - b[0]) / l];
        });
        let way = 0;
        const all = p.reduce((s, a, i) => s + Math.hypot(p[(i + 1) % n][0] - a[0], p[(i + 1) % n][1] - a[1]), 0),
          bars = sound ? (Math.round(all / sound) * sound) / all : 0; // the waveform goes around without a seam
        return p.map((a, i) => {
          const from = way;
          way += Math.hypot(p[(i + 1) % n][0] - a[0], p[(i + 1) % n][1] - a[1]);
          const u = edge[(i + n - 1) % n],
            v = edge[i],
            c = u[0] * v[0] + u[1] * v[1],
            s = [u[0] + v[0], u[1] + v[1]],
            l = Math.hypot(s[0], s[1]) || 1,
            soft = c > 0.82 ? [s[0] / l, s[1] / l] : null;
          return {
            x: a[0],
            y: a[1],
            mx: -s[0] / (1 + c),
            my: -s[1] / (1 + c),
            before: soft || u,
            after: soft || v,
            from: from * bars,
            to: way * bars,
          };
        });
      });
      const put = (q, n, [d, z, slope, tone], isWall) => {
        const a = (slope * PI) / 2,
          c = Math.cos(a),
          k = Math.max(d, isWall ? wall : skin);
        D.push(q.x + q.mx * d, q.y + q.my * d, z, n[0] * c, n[1] * c, Math.sin(a), q.x + q.mx * k, -(q.y + q.my * k), tone, 0);
      };
      const wave = (q, n, z, way) => D.push(q.x, q.y, z, n[0], n[1], 0, way, 0, 1, 3);
      for (const ring of rings)
        for (let i = 0; i < ring.length; i++) {
          const a = ring[i],
            b = ring[(i + 1) % ring.length];
          for (let j = 1; j < profile.length; j++) {
            const s = profile[j - 1],
              t = profile[j],
              w = t[2] === 0;
            if (sound && j === 1) {
              wave(a, a.after, s[1], a.from);
              wave(b, b.before, s[1], a.to);
              wave(b, b.before, t[1], a.to);
              wave(a, a.after, s[1], a.from);
              wave(b, b.before, t[1], a.to);
              wave(a, a.after, t[1], a.from);
              continue;
            }
            put(a, a.after, s, w);
            put(b, b.before, s, w);
            put(b, b.before, t, w);
            put(a, a.after, s, w);
            put(b, b.before, t, w);
            put(a, a.after, t, w);
          }
        }
      const top = profile[profile.length - 1],
        points = rings.map((ring) => ring.map((q) => new THREE.Vector2(q.x + q.mx * top[0], q.y + q.my * top[0]))),
        all = points.flat();
      for (const f of THREE.ShapeUtils.triangulateShape(points[0], points.slice(1)))
        for (const i of f) D.push(all[i].x, all[i].y, top[1], 0, 0, 1, all[i].x, -all[i].y, 1, 0);
      this.parts.push({ lines, low: profile[0][1], high: top[1] });
      return this;
    }

    // A plate or a key: straight walls and a rounded edge
    plate(lines, low, high, { edge = 1.4, steps = 3, dark = 0.35, light = 0.8, ...o } = {}) {
      if (typeof lines[0][0] === 'number') lines = [lines];
      const p = [
        [0, low, 0, dark],
        [0, high - edge, 0, light],
      ];
      for (let i = 1; i <= steps; i++) {
        const a = ((i / steps) * PI) / 2;
        p.push([edge * (1 - Math.cos(a)), high - edge + edge * Math.sin(a), i / steps, 1]);
      }
      return this.loft(lines, p, o);
    }
    knob(x, y, r, low, high, o = {}) {
      const e = 2.2,
        t = r * 0.05,
        p = [
          [0, low, 0, 0.3],
          [0, low + 2.5, 0, 0.75],
          [t * 0.4, low + 3.2, 0, 0.45],
          [t, high - e, 0, 0.95],
        ];
      for (let i = 1; i <= 4; i++) {
        const a = (i / 4) * (PI / 2);
        p.push([t + e * (1 - Math.cos(a)), high - e + e * Math.sin(a), i / 4, 1]);
      }
      return this.loft([disc(x, y, r, 56)], p, { skin: 1, wall: 4, ...o });
    }
    dome(x, y, r, low, high, n = 28) {
      const p = [];
      for (let i = 0; i <= 5; i++) {
        const a = (i / 5) * PI * 0.47;
        p.push([r * (1 - Math.cos(a)), low + (high - low) * Math.sin(a), i / 5.3, 0.75 + i * 0.05]);
      }
      return this.loft([disc(x, y, r, n)], p, { skin: 0.4 });
    }

    // Keeps what lies on one side of a plane (axis 0: x, 1: y; side 1: beyond "at", -1: before it) and closes the cut
    // down to the depth "low".
    cut(axis, at, side, low) {
      const S = this.data,
        D = [],
        d = [0, 0, 0];
      for (let i = 0; i < S.length; i += SIZE * 3) {
        for (let k = 0; k < 3; k++) d[k] = (S[i + k * SIZE + axis] - at) * side;
        if (d[0] >= 0 && d[1] >= 0 && d[2] >= 0) {
          for (let k = 0; k < SIZE * 3; k++) D.push(S[i + k]);
          continue;
        }
        if (d[0] <= 0 && d[1] <= 0 && d[2] <= 0) continue;
        const poly = [],
          seam = [];
        for (let k = 0; k < 3; k++) {
          const a = i + k * SIZE,
            m = (k + 1) % 3,
            b = i + m * SIZE;
          if (d[k] >= 0) poly.push(S.slice(a, a + SIZE));
          if (d[k] >= 0 !== d[m] >= 0) {
            // always from the same end, so that both neighbours of a cut get exactly the same point
            const turn = d[k] < d[m],
              f = turn ? d[k] / (d[k] - d[m]) : d[m] / (d[m] - d[k]),
              from = turn ? a : b,
              to = turn ? b : a,
              v = [];
            for (let q = 0; q < SIZE; q++) v.push(S[from + q] + (S[to + q] - S[from + q]) * f);
            v[axis] = at;
            poly.push(v);
            seam.push(v);
          }
        }
        for (let k = 2; k < poly.length; k++) D.push(...poly[0], ...poly[k - 1], ...poly[k]);
        if (S[i + 9] === 1 || S[i + 9] === 2 || seam.length !== 2 || (S[i + 5] + S[i + SIZE + 5] + S[i + 2 * SIZE + 5]) / 3 < 0.02) continue;
        const [p, q] = seam,
          other = 1 - axis,
          n = axis ? [0, -side, 0] : [-side, 0, 0];
        if (Math.abs(p[other] - q[other]) < 1e-4) continue;
        const [a, b] = p[other] < q[other] === ((axis === 0) === side > 0) ? [p, q] : [q, p],
          at4 = (v, z) => [v[0], v[1], z, ...n, v[6], v[7], 1, 1 + axis];
        D.push(...at4(a, a[2]), ...at4(b, b[2]), ...at4(b, low));
        D.push(...at4(a, a[2]), ...at4(b, low), ...at4(a, low));
      }
      return new Body(D);
    }
    // A block out of the body: [left, top, right, bottom] in points of the window
    piece([l, t, r, b], low) {
      const S = this.data,
        near = [];
      for (let i = 0; i < S.length; i += SIZE * 3) {
        const x = [S[i], S[i + SIZE], S[i + 2 * SIZE]],
          y = [S[i + 1], S[i + SIZE + 1], S[i + 2 * SIZE + 1]];
        if (Math.max(...x) > l && Math.min(...x) < r && Math.max(...y) > -b && Math.min(...y) < -t)
          for (let k = 0; k < SIZE * 3; k++) near.push(S[i + k]);
      }
      return new Body(near).cut(0, l, 1, low).cut(0, r, -1, low).cut(1, -t, -1, low).cut(1, -b, 1, low);
    }
    // Slices between the given places, from left to right
    slices(places, low) {
      if (!places.length) return [this];
      const m = places.length >> 1,
        at = places[m];
      return [...this.cut(0, at, -1, low).slices(places.slice(0, m), low), ...this.cut(0, at, 1, low).slices(places.slice(m + 1), low)];
    }

    // The finished geometry; x, y becomes its origin
    geometry(x = 0, y = 0) {
      const D = this.data,
        n = D.length / SIZE,
        pos = new Float32Array(n * 3),
        nor = new Float32Array(n * 3),
        pic = new Float32Array(n * 2),
        kind = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        const k = i * SIZE;
        pos.set([D[k] - x, D[k + 1] + y, D[k + 2]], i * 3);
        nor.set([D[k + 3], D[k + 4], D[k + 5]], i * 3);
        pic.set([D[k + 6], D[k + 7]], i * 2);
        kind.set([D[k + 8], D[k + 9]], i * 2);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      g.setAttribute('pic', new THREE.BufferAttribute(pic, 2));
      g.setAttribute('kind', new THREE.BufferAttribute(kind, 2));
      return g;
    }

    // What the raised parts take from the light beneath them, as a grey picture of the whole window
    shadows(scale = 1) {
      const c = document.createElement('canvas'),
        g = c.getContext('2d');
      c.width = 1152 * scale;
      c.height = 648 * scale;
      g.fillStyle = '#fff';
      g.fillRect(0, 0, c.width, c.height);
      for (const p of [...this.parts].sort((a, b) => a.high - b.high)) {
        const h = p.high - p.low;
        if (h < 0.5 || p.low < -1) continue;
        const path = new Path2D();
        for (const line of p.lines) {
          line.forEach(([x, y], i) => (i ? path.lineTo(x * scale, -y * scale) : path.moveTo(x * scale, -y * scale)));
          path.closePath();
        }
        const fall = (blur, x, y, a) => {
          g.shadowColor = `rgba(0,0,0,${a})`;
          g.shadowBlur = blur * scale;
          g.shadowOffsetX = x * scale;
          g.shadowOffsetY = y * scale;
          g.fill(path, 'evenodd');
        };
        fall(h * 1.3 + 2, h * 0.16, h * 0.45, 0.62);
        fall(h * 0.35 + 1.5, 0, h * 0.06, 0.5);
      }
      return c;
    }
  }

  /* ---- the plugin window as a device: "console" is the first of its three designs, "neon" the second */

  const LOW = -26; // underside of the device
  function device(design, low = LOW) {
    const neon = design === 'neon',
      b = new Body(),
      box = neon ? rounded : chamfered,
      keyEdge = neon ? 6 : 4,
      key = (x, y, w, h, from = 0, high = from + 8, r = keyEdge) =>
        b.plate(rounded(x + 0.75, y + 0.75, w - 1.5, h - 1.5, Math.min(r, h * 0.3)), from, high, { edge: 1.7, skin: 0.7, wall: 3.6, dark: 0.3 }),
      deck = (x, y, w, h, c, high) => b.plate(box(x, y, w, h, c), 0, high, { edge: 1, steps: 2, skin: 0.5, wall: 2 });

    // body, floor and frame
    if (neon) b.plate(rounded(0, 0, 1152, 648, 14), low, 0, { edge: 2, skin: 1.5 });
    else {
      b.plate(chamfered(0, 0, 1152, 648, 19), low, 0, { edge: 0.5, steps: 1, skin: 2, dark: 0.12 });
      b.plate([chamfered(0, 0, 1152, 648, 19), chamfered(23, 19, 1106, 610, 10).reverse()], 0, 9, { edge: 2, skin: 2 });
      const lamp = (x, y, w, h) => b.plate(rounded(x, y, w, h, 3), 9, 13, { edge: 1.5, skin: 1.4, wall: 1.6, dark: 0.7 });
      for (const [x, y, w, h] of [
        [456, 4, 240, 13],
        [471, 631, 210, 13],
        [366, 632, 74, 11],
        [712, 632, 74, 11],
        [6, 224, 12, 148],
        [1134, 224, 12, 148],
        [1086, 5, 34, 8],
        [32, 635, 34, 8],
        [1086, 635, 34, 8],
      ])
        lamp(x, y, w, h);
      for (const [x, y] of [
        [14, 14],
        [14, 634],
        [14, 140],
        [14, 445],
        [180, 11],
        [180, 637],
      ])
        for (const u of [x, 1152 - x]) b.plate(disc(u, y, 3.8, 16), 9, 11.2, { edge: 1, steps: 2, skin: 0.5 });
    }

    // header with the pages of the window
    deck(34, 26, 1084, 44, neon ? 8 : 6, 4);
    for (const [x, w] of [
      [562, 84],
      [652, 88],
      [746, 98],
      [850, 88],
      [944, 34],
    ])
      key(x, 34, w, 28, 4, 11);
    key(1014, 35, 92, 26, 4, 7);

    // preset display, its knob and keys, lights
    b.plate(rounded(34, 78, 352, 78, neon ? 8 : 5), 0, 3, { edge: 1, steps: 2, skin: 0.5, wall: 2 });
    b.knob(76, 117, 26.1, 3, 23, { skin: 1.6 });
    for (const [x, w] of [
      [34, 92],
      [130, 80],
      [214, 80],
      [298, 88],
    ])
      key(x, 160, w, 22, 0, 7);
    b.plate(rounded(396, 78, 172, 76, neon ? 7 : 5), 0, 3, { edge: 1, steps: 2, skin: 0.5, wall: 2 });
    for (let i = 0; i < 4; i++) b.dome(396 + 43 * (i + 0.5), 108.4, 5.5, 3, 8);

    // effects, variations, user banks
    for (let i = 0; i < 6; i++) key(578 + i * 90, 78, 86, 33);
    for (let i = 0; i < 5; i++) key(578 + i * 108, 115, 104, 33);
    for (let i = 0; i < 4; i++) key(578 + i * 52, 152, 48, 30);
    for (let i = 0; i < 4; i++) key(796 + i * 81, 152, 77, 30);

    // 16 knobs
    deck(34, 188, 1084, 240, neon ? 10 : 9, 3);
    for (let i = 0; i < 16; i++) b.knob(110.5 + 133 * (i % 8), i < 8 ? 239 : 359, neon ? 21 : 17.8, 3, neon ? 16 : 22);
    key(477, 288, 64, 16, 3, 8);
    key(477, 408, 64, 16, 3, 8);
    if (!neon)
      for (const [x, y] of [
        [43, 197],
        [1109, 197],
        [43, 419],
        [1109, 419],
      ])
        b.plate(disc(x, y, 2.7, 14), 3, 4.6, { edge: 0.8, steps: 2, skin: 0.4 });

    // looper
    deck(34, 432, 1084, 66, neon ? 8 : 7, 4);
    for (const [x, w] of [
      [44, 92],
      [142, 78],
      [226, 86],
      [318, 72],
      [396, 88],
      [490, 62],
    ])
      key(x, 438, w, 25, 4, 11);
    for (let i = 0; i < 6; i++) key(44 + 114 * i, 467, 108, 24, 4, 11);

    // foot switches
    for (let i = 0; i < 3; i++) {
      const x = 36 + 365 * i,
        cx = x + 17.5 + (neon ? 14 : 22);
      b.plate(box(x, 508, 349, 74, neon ? 8 : 7), 0, 6, { edge: 1.3, skin: 0.6, wall: 2 });
      b.plate(disc(cx, 545, 17.5, 48), 6, 13, { edge: 2.2, skin: 1, wall: 1.4, dark: 0.4 });
      b.dome(cx, 545, neon ? 10.9 : 11.5, 13, 19, 40);
      if (!neon)
        for (const u of [x + 9, x + 340]) for (const v of [517, 573]) b.plate(disc(u, v, 2.6, 14), 6, 7.4, { edge: 0.7, steps: 2, skin: 0.4 });
    }

    // line with explanations
    if (!neon) deck(34, 592, 1084, 24, 5, 2);
    return b;
  }

  window.Solids = { Body, device, LOW, rounded, chamfered, disc };
})();
