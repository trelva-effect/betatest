/* Trelva website – builds the 3D bodies, puts them into their places on the page and moves them.
   Every body takes its place from an element of the page. Without the 3D scene, the page looks flat but is complete. */
(function () {
  'use strict';
  const T = THREE,
    { Body, device, LOW, rounded } = window.Solids,
    html = document.documentElement,
    $ = (q, e = document) => e.querySelector(q),
    $$ = (q, e = document) => [...e.querySelectorAll(q)],
    clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)),
    mix = (a, b, k) => a + (b - a) * k,
    ease = (k) => k * k * (3 - 2 * k),
    chance = (i, k = 1) => {
      const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
      return s - Math.floor(s);
    },
    calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let stage,
    things = [],
    clock = 0; // seconds since the scene was shown

  const box = (e) => {
    const r = e.getBoundingClientRect();
    return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height };
  };

  // A number that swings to its target like something on a spring
  class Spring {
    constructor(v = 0, stiff = 120, damp = 17) {
      Object.assign(this, { v, to: v, u: 0, stiff, damp });
    }
    step(dt, tiny = 0.002) {
      if (calm) this.v = this.to;
      for (let i = 0; i < 2; i++) {
        this.u += ((this.to - this.v) * this.stiff - this.u * this.damp) * dt * 0.5;
        this.v += this.u * dt * 0.5;
      }
      if (Math.abs(this.to - this.v) > tiny || Math.abs(this.u) > tiny * 8) return true;
      this.v = this.to;
      this.u = 0;
      return false;
    }
  }

  const pointer = { x: 0, y: 0, on: false }, // in the window
    eye = { x: new Spring(0, 40, 13), y: new Spring(0, 40, 13) };
  // How close the pointer is to a place of the page, 1 to 0
  const close = (x, y, rx, ry) => (pointer.on ? Math.exp(-(((pointer.x - x) / rx) ** 2) - ((pointer.y + scrollY - y) / ry) ** 2) : 0);

  function mesh(body, look, [x, y] = [0, 0], edges) {
    const m = new T.Mesh(body.geometry(x, y), stage.solid(look));
    m.frustumCulled = false;
    m.u = m.material.userData.u;
    if (edges) m.u.uBox.value.set(...edges);
    return m;
  }

  /* ------------------------------------------------------------------ the name, cut into slices like a beat */

  const CUTS = { T: 2, R: 4, E: 3, L: 6, V: 8, A: 4 };
  class Word {
    constructor(el) {
      this.el = el;
      this.group = new T.Group();
      this.slices = [];
      const deep = -96;
      let x = 0;
      for (const c of el.textContent.trim()) {
        const { w, lines } = window.TRELVA_LETTERS[c],
          points = lines.map((l) => Array.from({ length: l.length / 2 }, (_, i) => [l[2 * i] * 100, l[2 * i + 1] * 100])),
          xs = points[0].map((p) => p[0]),
          l = Math.min(...xs),
          r = Math.max(...xs),
          n = CUTS[c] || 4,
          at = Array.from({ length: n + 1 }, (_, i) => mix(l, r, i / n));
        new Body()
          .plate(points, deep, 0, { edge: 1.8, steps: 4, sound: 6.4 })
          .slices(at.slice(1, -1), deep)
          .forEach((s, i) => {
            const k = this.slices.length,
              m = mesh(
                s,
                { self: 0.66, deep: [0, deep], colour: '#eef3ff', rough: 0.24, metal: 0.35, wave: [6.4, k * 0.37, 0.84, 0.16] },
                [0, 0],
                [i ? at[i] : -1e4, -1e4, i < n - 1 ? at[i + 1] : 1e4, 1e4],
              );
            m.position.x = x * 100;
            this.group.add(m);
            this.slices.push({
              m,
              mid: x * 100 + (at[i] + at[i + 1]) / 2,
              y: new Spring(0, 150, 15),
              z: new Spring(0, 130, 16),
              dir: k % 2 ? 1 : -1,
              a: chance(k),
              b: chance(k, 2),
            });
          });
        x += w + 0.171;
      }
      this.width = (x - 0.171) * 100;
      this.deep = new Spring(calm ? 1 : 0, 26, 9);
      this.deep.to = 1;
      stage.scene.add(this.group);
    }
    place() {
      const b = box(this.el),
        size = parseFloat(getComputedStyle(this.el).fontSize) * 0.7;
      this.s = size / 100;
      this.b = b;
      this.top = b.y - 200;
      this.bottom = b.y + b.h + 200;
      this.group.position.set(b.x + b.w / 2 - (this.width * this.s) / 2, -(b.y + b.h / 2 + size / 2), 0);
    }
    move(dt) {
      const { s, b } = this,
        gone = calm ? 0 : clamp(scrollY / (b.y + b.h)) ** 1.6;
      let busy = this.deep.step(dt);
      this.group.scale.set(s, s, s * Math.max(0.002, this.deep.v));
      this.slices.forEach((q, i) => {
        const near = close(this.group.position.x + q.mid * s, b.y + b.h / 2, 74, 90),
          start = !calm && clock > 0.06 + i * 0.011 && clock < 0.3 + i * 0.011 ? 1 : 0;
        q.y.to = q.dir * ((14 + 30 * q.a) * start + 13 * near) + (q.dir > 0 ? 14 + 66 * q.a : 12 * q.a - 8) * gone;
        q.z.to = (q.b * 130 - 10) * start + (q.b * 150 - 40) * gone + 44 * near;
        busy = q.y.step(dt, 0.02) || busy;
        busy = q.z.step(dt, 0.02) || busy;
        q.m.position.y = q.y.v / s;
        q.m.position.z = q.z.v / s;
        q.m.u.uGlow.value = clamp((Math.abs(q.y.v) + Math.abs(q.z.v) * 0.3) / 30) * 0.3;
      });
      return busy;
    }
  }

  /* ------------------------------------------------------------------ the plugin window as a device. It comes in eight
     slices and locks together when it reaches the middle of the browser window. The slice under the pointer rises. */

  class Device {
    constructor(el, picture) {
      this.el = el;
      const low = -46,
        b = device('console', low),
        look = {
          pic: stage.texture(picture),
          shade: stage.texture(b.shadows(), false),
          map: [0, 0, 1 / 1152, 1 / 648],
          self: 0.66,
          metal: 0.18,
          rough: 0.42,
          room: 0.72,
        },
        at = [-1e4, ...[1, 2, 3, 4, 5, 6, 7].map((i) => 44 + 133 * i), 1e4];
      this.group = new T.Group();
      this.whole = mesh(b, look, [576, 324]);
      this.group.add(this.whole);
      this.slabs = b.slices(at.slice(1, -1), low).map((s, i) => {
        const mid = 44 + 133 * i + 66.5,
          m = mesh(s, { ...look, deep: [0, low], wave: [5.2, i * 0.31, 0.82, 0.4] }, [mid, 324], [at[i] - mid, -1e4, at[i + 1] - mid, 1e4]);
        this.group.add(m);
        return {
          m,
          k: new Spring(0, 60 + 70 * chance(i, 5), 13),
          lift: new Spring(0, 110, 12),
          mid: mid - 576,
          up: [0.1, -0.6, 0.45, -0.15, 0.9, -0.4, 0.3, -0.75][i],
          out: [0.2, 0.9, 0.1, 0.65, 0.35, 1, 0, 0.55][i],
          turn: [-0.42, -0.3, -0.36, -0.2, 0.22, 0.34, 0.28, 0.42][i],
        };
      });
      this.open = new Spring(0, 70, 15);
      this.deep = new Spring(calm ? 1 : 0, 26, 9);
      this.deep.to = 1;
      this.rx = new Spring(0, 60, 14);
      this.ry = new Spring(0, 60, 14);
      this.dark = stage.fall({ w: 1100, h: 610, soft: 30, dark: 0.75 });
      this.dark.position.set(0, -26, low - 10);
      this.group.add(this.dark);
      stage.scene.add(this.group);
    }
    place() {
      const b = (this.b = box(this.el));
      this.s = (b.w / 1152) * 0.975;
      this.top = b.y - 160;
      this.bottom = b.y + b.h + 160;
      this.group.position.set(b.x + b.w / 2, -(b.y + b.h / 2), 0);
    }
    move(dt) {
      const { s, b } = this,
        mid = b.y + b.h / 2 - scrollY,
        start = clock > 0.1 && clock < 0.62 ? 0.75 : 0,
        open = calm || clock < 0.1 ? 0 : Math.max(start, ease(clamp((mid / innerHeight - 0.64) / 0.34))),
        px = pointer.on ? clamp((pointer.x - b.x - b.w / 2) / (b.w / 2), -1.3, 1.3) : 0,
        py = pointer.on ? clamp((pointer.y - mid) / (b.h / 2), -1.3, 1.3) : 0;
      let busy = this.deep.step(dt),
        closed = true;
      this.open.to = open;
      this.rx.to = -0.42 * open - 0.035 + py * 0.045;
      this.ry.to = px * 0.06;
      for (const q of [this.open, this.rx, this.ry]) busy = q.step(dt, 0.0005) || busy;
      this.group.scale.set(s, s, s * Math.max(0.002, this.deep.v));
      this.group.rotation.set(this.rx.v, this.ry.v, 0);
      this.slabs.forEach((q, i) => {
        q.k.to = open;
        const away = (pointer.x - b.x - b.w / 2 - q.mid * s) / (92 * s);
        q.lift.to = Math.abs(py) < 1 && pointer.on && !calm ? Math.exp(-away * away) * (1 - open) : 0;
        busy = q.k.step(dt, 0.0008) || busy;
        busy = q.lift.step(dt) || busy;
        const k = Math.max(0, q.k.v),
          up = Math.max(0, q.lift.v);
        if (k + up > 0.003) closed = false;
        q.m.position.set(q.mid + (i - 3.5) * 15 * k, q.up * 46 * k, q.out * 70 * k + 40 * up);
        q.m.rotation.y = q.turn * k;
        q.m.u.uGlow.value = clamp(k * 3 + up * 1.4) * 0.32;
      });
      this.whole.visible = closed;
      for (const q of this.slabs) q.m.visible = !closed;
      this.dark.material.uniforms.uSize.value.w = 0.75 * this.deep.v * (1 - 0.6 * this.open.v);
      return busy;
    }
  }

  /* ------------------------------------------------------------------ blocks cut out of the device, one group per card */

  const knob = (i, row) => [`row${row}`, [54.5 + 133 * i, row === 1 ? 190 : 310, 166.5 + 133 * i, row === 1 ? 306 : 426]];
  // blocks: part of the picture, its piece [left, top, right, bottom], then its place in the group: x, y, height
  const GROUPS = {
    effects: {
      size: 0.8,
      turn: 0.06,
      blocks: [
        ['effects', [576, 76, 756, 113], -91, 44, 30],
        ['effects', [756, 76, 936, 113], 91, 44, 22],
        ['effects', [936, 76, 1116, 113], -109, 0, 9],
        ['effects', [576, 113, 792, 150], 91, 0, 15],
        ['effects', [792, 113, 1008, 150], -55, -44, 0],
        ['effects', [1008, 113, 1116, 150], 109, -44, 6],
      ],
    },
    rhythm: { size: 0.71, turn: 0.32, blocks: [0, 1, 2, 3].map((i) => [...knob(i, 1), ((i % 2) - 0.5) * 122, i < 2 ? 61 : -61, [30, 4, 14, 44][i]]) },
    space: {
      size: 0.65,
      turn: -0.16,
      blocks: [
        [...knob(4, 1), -120, 60, 6],
        [...knob(4, 2), 0, 60, 26],
        [...knob(5, 1), 120, 60, 12],
        [...knob(1, 2), -120, -60, 20],
        [...knob(2, 2), 0, -60, 0],
        [...knob(5, 2), 120, -60, 30],
      ],
    },
    looper: {
      size: 0.84,
      turn: 0.06,
      blocks: [
        ['looper', [41, 435, 315, 466], 0, 40, 34],
        ['looper', [41, 464, 383, 495], 0, 0, 17],
        ['looper', [383, 464, 725, 495], 0, -40, 0],
      ],
    },
    foot: {
      size: 0.68,
      turn: 0.12,
      blocks: [
        ['tap', [34, 506, 214, 584], -112, 60, 36],
        ['bypass', [399, 506, 579, 584], 0, 0, 18],
        ['hold', [764, 506, 944, 584], 112, -60, 0],
      ],
    },
    presets: { size: 0.8, turn: -0.12, blocks: [['display', [32, 76, 388, 184], 0, 0, 10]] },
  };
  class Blocks {
    constructor(el, neon, pic, shade) {
      this.el = el;
      this.card = el.parentElement;
      const P = window.TRELVA_PIECES,
        [W, H] = P.size,
        g = (this.g = GROUPS[el.dataset.piece]),
        accent = getComputedStyle(this.card).getPropertyValue('--accent').trim() || '#32dff5';
      this.group = new T.Group();
      this.blocks = g.blocks.map(([part, r, x, y, z], i) => {
        const [px, py, , , ax, ay] = P.parts[part],
          cx = (r[0] + r[2]) / 2,
          cy = (r[1] + r[3]) / 2,
          m = mesh(
            neon.piece(r, LOW),
            {
              pic,
              shade,
              map: [(ax - px * P.scale) / W, (ay - py * P.scale) / H, P.scale / W, P.scale / H],
              self: 0.9,
              rough: 0.28,
              room: 0.3,
              cut: [accent, '#5a4be0'],
              wave: [4.4, i * 0.43, 0.8, 0.55],
              bias: -0.4,
            },
            [cx, cy],
            [r[0] - cx, r[1] - cy, r[2] - cx, r[3] - cy],
          );
        m.u.uGlow.value = 0.22;
        m.position.set(x, y, z);
        this.group.add(m);
        return { m, x, y, z, k: new Spring(calm ? 1 : 0, 70, 13) };
      });
      this.lift = new Spring(0, 90, 14);
      this.card.addEventListener('pointerenter', () => this.hover(1));
      this.card.addEventListener('pointerleave', () => this.hover(0));
      this.since = calm ? -1e9 : Infinity;
      stage.scene.add(this.group);
      this.dark = stage.fall({ soft: 20, dark: 0.6 });
      this.light = stage.fall({ soft: 44, dark: 0, tint: accent, light: 0.16 });
      stage.scene.add(this.dark, this.light);
    }
    hover(on) {
      this.lift.to = on;
      wake();
    }
    place() {
      const b = box(this.el),
        c = box(this.card),
        s = (this.s = Math.min(1.15, b.w / 318) * this.g.size),
        x = b.x + b.w / 2,
        y = b.y + b.h / 2;
      this.top = c.y - 60;
      this.bottom = b.y + b.h + 60;
      this.at = b.y + b.h / 2;
      this.group.scale.setScalar(s);
      this.mid = { x, y: y - 3 };
      const wide = Math.max(...this.g.blocks.map(([, r, bx]) => Math.abs(bx) * 2 + r[2] - r[0])) * s,
        high = Math.max(...this.g.blocks.map(([, r, , by]) => Math.abs(by) * 2 + r[3] - r[1])) * s * 0.8;
      this.dark.material.uniforms.uSize.value.set(wide * 0.94, high * 0.9, 17, 0.6);
      this.light.material.uniforms.uSize.value.set(wide * 0.8, high * 0.7, 40, 0);
      this.dark.position.set(x, -y - 20, 0.5);
      this.light.position.set(x, -y - 6, 0.4);
    }
    move(dt) {
      const seen = this.at - scrollY < innerHeight * 0.93;
      if (seen && this.since === Infinity) this.since = clock;
      let busy = this.lift.step(dt),
        all = 0;
      const up = this.lift.v,
        px = pointer.on ? clamp((pointer.x - this.mid.x) / 180, -1, 1) * up : 0;
      this.group.rotation.set(-0.58 + 0.1 * up, px * 0.16, this.g.turn * (1 - 0.35 * up));
      const down = new T.Vector3(0, 0, -230 / this.s).applyQuaternion(this.group.quaternion.clone().invert()); // straight into the page
      this.blocks.forEach((q, i) => {
        q.k.to = clock - this.since > 0.05 + i * 0.07 ? 1 : 0;
        busy = q.k.step(dt) || busy || (seen && !q.k.to);
        const k = q.k.v,
          apart = 1 + 0.07 * up;
        q.m.position.set(q.x * apart, q.y * apart, q.z * (1 + 0.5 * up)).addScaledVector(down, 1 - k);
        q.m.visible = k > 0.01;
        all += k / this.blocks.length;
      });
      const z = 66 + 16 * up,
        near = z / stage.eye,
        ey = scrollY + innerHeight / 2;
      this.group.position.set(mix(this.mid.x, stage.w / 2, near), -mix(this.mid.y, ey, near), z);
      this.dark.visible = this.light.visible = all > 0.01;
      this.dark.material.uniforms.uSize.value.w = 0.6 * clamp(all);
      return busy;
    }
  }

  // The surface of the page around the cards. It hides the blocks while they are still below it.
  class Lid {
    constructor(el) {
      this.el = el;
      this.group = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ colorWrite: false }));
      this.group.renderOrder = -10;
      stage.scene.add(this.group);
    }
    place() {
      const b = box(this.el);
      this.top = b.y - 90;
      this.bottom = b.y + b.h + 240;
      this.group.scale.set(stage.w * 1.5, this.bottom - this.top, 1);
      this.group.position.set(stage.w / 2, -(this.top + this.bottom) / 2, 0);
    }
    move() {
      return false;
    }
  }

  /* ------------------------------------------------------------------ the manuals */

  class Book {
    constructor(link, i, pic) {
      this.el = $('i', link);
      const col = i % 3,
        row = Math.floor(i / 3),
        w = 105,
        h = 148.5;
      this.m = mesh(new Body().plate(rounded(-w / 2, -h / 2, w, h, 1.6, 3), 0, col ? 8 : 4, { edge: 0.5, steps: 2, dark: 0.45, light: 0.85 }), {
        pic,
        map: [col / 3 + 1 / 6, row / 2 + 1 / 4, 1 / 3 / w, 1 / 2 / h],
        colour: '#dadbe0',
        self: 0.36,
        rough: 0.55,
        room: 0.3,
        bias: -0.5,
      });
      this.group = new T.Group();
      this.group.add(this.m);
      this.lean = [0.1, -0.05, 0.07, -0.08, 0.05, -0.1][i];
      this.dark = stage.fall({ soft: 12, dark: 0.6 });
      this.k = new Spring(calm ? 1 : 0, 70, 12);
      this.lift = new Spring(0, 90, 13);
      this.wait = 0.05 + col * 0.09 + row * 0.12;
      this.since = calm ? -1e9 : Infinity;
      link.addEventListener('pointerenter', () => this.hover(1));
      link.addEventListener('pointerleave', () => this.hover(0));
      link.addEventListener('focus', () => this.hover(link.matches(':focus-visible') ? 1 : 0));
      link.addEventListener('blur', () => this.hover(0));
      stage.scene.add(this.group, this.dark);
    }
    hover(on) {
      this.lift.to = on;
      wake();
    }
    place() {
      const b = box(this.el);
      this.b = b;
      this.top = b.y - 60;
      this.bottom = b.y + b.h + 60;
      this.group.scale.setScalar(b.w / 105);
    }
    move(dt) {
      const { b } = this,
        seen = b.y + b.h * 0.6 - scrollY < innerHeight;
      if (seen && this.since === Infinity) this.since = clock;
      this.k.to = clock - this.since > this.wait ? 1 : 0;
      let busy = this.k.step(dt);
      busy = this.lift.step(dt) || busy || (seen && !this.k.to);
      const k = this.k.v,
        up = this.lift.v,
        z = 34 + 40 * up + (1 - k) * 260,
        near = z / stage.eye,
        x = b.x + b.w / 2,
        y = b.y + b.h / 2 - 5 * up - (1 - k) * 60;
      this.group.position.set(mix(x, stage.w / 2, near), -mix(y, scrollY + innerHeight / 2, near), z);
      this.group.rotation.set(-0.62 + 0.34 * up + (1 - k) * 0.9, 0.05 * up, this.lean * (1 - 0.6 * up) + (1 - k) * 0.5);
      this.group.visible = k > 0.004;
      this.dark.position.set(x + 3, -(b.y + b.h / 2 + 12 + 5 * up), 0.5);
      this.dark.material.uniforms.uSize.value.set(b.w * 0.94, b.h * 0.72, 9 + 6 * up + 14 * Math.max(0, 1 - k), 0.62 * clamp(k) * (1 - 0.25 * up));
      return busy;
    }
  }

  /* ------------------------------------------------------------------ drawing: only while something moves */

  const pace = { slow: 0, n: 0 };
  let last = 0,
    running = false,
    awake = 0;
  function wake(ms = 0) {
    awake = Math.max(awake, performance.now() + ms);
    if (running || !html.classList.contains('shown') || !html.classList.contains('solid')) return;
    running = true;
    last = 0;
    requestAnimationFrame(frame);
  }
  function frame(now) {
    const real = last ? (now - last) / 1000 : 0.016,
      dt = Math.min(0.04, real);
    last = now;
    const busy = draw(dt);
    keepPace(real);
    if (busy || now < awake) requestAnimationFrame(frame);
    else running = false;
  }
  function draw(dt = 0) {
    clock += dt;
    const y = clamp(scrollY, 0, html.scrollHeight - innerHeight);
    let busy = clock < 0.8; // the opening
    busy = eye.x.step(dt, 0.2) || busy;
    busy = eye.y.step(dt, 0.2) || busy;
    for (const t of things) {
      const seen = t.bottom > y - stage.margin && t.top < y + innerHeight + stage.margin;
      for (const o of [t.group, t.dark, t.light]) if (o) o.visible = seen;
      if (seen) busy = t.move(dt) || busy;
    }
    stage.run.value = y * 0.016;
    stage.draw(y, eye.x.v, eye.y.v);
    return busy;
  }
  // A slow graphics chip gets a coarser picture instead of a jerky one.
  function keepPace(dt) {
    if (dt > 0.25) return;
    pace.slow += (dt - pace.slow) * 0.06;
    if (++pace.n < 50 || pace.slow < 0.024 || stage.coarse <= 0.5) return;
    stage.coarse = Math.max(0.5, stage.coarse * 0.8);
    pace.n = 0;
    pace.slow = 0.016;
    fit();
  }
  function fit() {
    stage.resize(html.clientWidth, innerHeight);
  }
  function layout() {
    fit();
    for (const t of things) {
      t.place();
      if (!t.el.offsetWidth) t.top = t.bottom = -1e9; // not shown on the page
    }
    wake(60);
  }

  /* ------------------------------------------------------------------ start */

  async function picture(name) {
    const local = window.TRELVA_LOCAL;
    if (!local && window.createImageBitmap) {
      const answer = await fetch(`img/${name}.webp`);
      if (!answer.ok) throw new Error(`${name}: ${answer.status}`);
      return createImageBitmap(await answer.blob());
    }
    const im = new Image();
    im.src = local ? local[name] : `img/${name}.webp`;
    await im.decode();
    return im;
  }
  const script = (src) =>
    new Promise((ok, no) => {
      const s = document.createElement('script');
      Object.assign(s, { src, onload: ok, onerror: no });
      document.head.append(s);
    });
  const pause = () => new Promise((done) => setTimeout(done));

  async function start() {
    const canvas = $('#space canvas'),
      t0 = performance.now(),
      times = [],
      lap = (what) => times.push(`${what} ${Math.round(performance.now() - t0)}`);
    // Pictures of a page that was opened from the disk are not allowed in WebGL. They are in a script for this case.
    if (location.protocol === 'file:') await script('js/local.js');
    stage = new window.Stage(canvas);
    fit();
    canvas.addEventListener('webglcontextlost', () => setTimeout(() => html.classList.remove('solid'), 1500));
    canvas.addEventListener('webglcontextrestored', () => performance.now() > 1e4 && location.reload());
    lap('stage');
    const pictures = Promise.all(['trelva', 'pieces', 'covers'].map(picture)),
      light = stage.studio();
    await pause();
    const word = new Word($('h1'));
    await pause();
    lap('word');
    const neon = device('neon'),
      shade = stage.texture(neon.shadows(), false);
    await pause();
    const [win, pieces, covers] = await pictures;
    lap('pictures');
    const machine = new Device($('.preview'), win);
    await pause();
    lap('device');
    const pic = stage.texture(pieces),
      cards = [];
    for (const e of $$('.show')) {
      cards.push(new Blocks(e, neon, pic, shade));
      await pause();
    }
    const paper = stage.texture(covers),
      books = $$('.book').map((e, i) => new Book(e, i, paper));
    lap('blocks');
    await light;
    lap('light');
    const all = [word, machine, new Lid($('.features')), ...cards, ...books];
    // Everything goes to the graphics card while it is still out of sight, one after the other, so that the page stays responsive.
    for (const t of stage.pictures) {
      stage.renderer.initTexture(t);
      await pause();
    }
    await stage.renderer.compileAsync(stage.scene, stage.camera);
    lap('programs');
    stage.draw(0);
    lap('rehearsal');
    things = all;
    layout();
    draw(0);
    lap('drawn');
    html.classList.add('shown');
    if (location.hash === '#debug') console.log(times.join(', '));

    addEventListener('scroll', () => wake(80), { passive: true });
    addEventListener('resize', layout);
    new ResizeObserver(layout).observe(document.body);
    addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      Object.assign(pointer, { x: e.clientX, y: e.clientY, on: !calm });
      eye.x.to = calm ? 0 : (e.clientX / innerWidth - 0.5) * 260;
      eye.y.to = calm ? 0 : (e.clientY / innerHeight - 0.5) * 160;
      wake();
    });
    html.addEventListener('pointerleave', () => {
      pointer.on = false;
      eye.x.to = eye.y.to = 0;
      wake();
    });
    wake(400);
    window.trelva = { stage, things, word, machine, cards, draw, wake, layout, T, pointer };
    html.dataset.ready = '1';
  }
  start().catch((e) => {
    console.error(e);
    html.classList.remove('solid');
  });
})();
