/* Trelva website – camera, light and materials of the 3D scene.
   The scene uses the coordinates of the page: one unit is one CSS pixel, x runs to the right, y is negative because the
   page runs downwards, and z comes out of the screen. Whatever lies at z = 0 is exactly on the page. */
(function () {
  'use strict';
  const T = THREE;

  const VERTEX = `
    attribute vec2 pic; attribute vec2 kind;
    varying vec2 vPic; varying vec2 vKind; varying vec3 vAt;`;
  // A cut face shows the sound inside: a waveform of bars that moves along while the page is scrolled.
  const FRAGMENT = `
    uniform sampler2D uPic, uShade;
    uniform vec4 uMap, uBox, uWave;
    uniform vec3 uCutA, uCutB;
    uniform vec2 uDeep;
    uniform float uGlow, uSelf, uRoom, uBias, uRun;
    varying vec2 vPic; varying vec2 vKind; varying vec3 vAt;
    float shadow = 1.0;
    float loud(float i) {
      float grain = fract(i * 0.0791 + uWave.y), size = fract(sin(floor(i * 0.0791 + uWave.y) * 91.7) * 437.5);
      float env = pow(sin(3.14159 * pow(grain, 0.55 + size * 0.6)), 1.3) * (0.45 + 0.55 * size);
      return 0.1 + 0.9 * env * (0.62 + 0.38 * sin(i * 2.4 + size * 9.0));
    }
    vec3 inside(float along, float z) {
      float top = uDeep.x, low = uDeep.y, down = clamp((top - z) / (top - low), 0.0, 1.0);
      vec3 tint = mix(uCutA, uCutB, down);
      float s = along / uWave.x + uRun, i = floor(s), f = abs(s - i - 0.5), w = fwidth(s);
      float high = loud(i) * uWave.z * 0.5, off = abs(down - 0.5), v = fwidth(down) + 0.001;
      float bar = (1.0 - smoothstep(0.3 - w * 0.5, 0.3 + w * 0.5, f)) * (1.0 - smoothstep(high - v, high + v, off));
      bar = mix(bar, 0.6 * (1.0 - smoothstep(0.0, uWave.z * 0.42, off)), smoothstep(0.45, 0.9, w));
      float rim = exp(-abs(z - top) * uWave.w) + 0.5 * exp(-(z - low) * uWave.w);
      vec3 body = vec3(0.004, 0.008, 0.02) + tint * 0.07;
      if (z > top) return body * 1.6 + tint * rim * 0.5;
      return body + tint * (bar * (1.0 + 0.5 * (1.0 - off * 2.0)) + rim * 0.75);
    }`;

  class Stage {
    constructor(canvas) {
      this.canvas = canvas;
      this.margin = 170; // the canvas is higher than the window by this much at the top and at the bottom
      const r = (this.renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' }));
      r.debug.checkShaderErrors = location.hash === '#debug';
      r.setPixelRatio(1);
      r.setClearColor(0x000000, 0);
      r.outputColorSpace = T.SRGBColorSpace;
      this.scene = new T.Scene();
      this.camera = new T.PerspectiveCamera();
      this.camera.matrixAutoUpdate = false;
      this.white = new T.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
      this.white.colorSpace = T.SRGBColorSpace;
      this.white.needsUpdate = true;
      this.pictures = [];
      this.run = { value: 0 }; // how far the waveforms have moved
      const sun = new T.DirectionalLight(0xffffff, 1.1);
      sun.position.set(-0.7, 2, 1);
      this.scene.add(sun);
      this.coarse = 1;
    }

    /* ---- light: the two colours of the page, cyan from the left and purple from the right */

    room() {
      const room = new T.Scene(),
        square = new T.PlaneGeometry(1, 1),
        panel = (colour, power, x, y, z, w, h) => {
          const m = new T.Mesh(square, new T.MeshBasicMaterial({ color: new T.Color(colour).multiplyScalar(power), side: T.DoubleSide }));
          m.scale.set(w, h, 1);
          m.position.set(x, y, z);
          m.lookAt(0, 0, 0);
          room.add(m);
        };
      room.background = new T.Color('#060b16');
      panel('#32dff5', 7, -7, 0.5, 1.5, 5, 9);
      panel('#a45cf5', 8, 7, 0, 1.5, 5, 9);
      panel('#8fb8ff', 5, -1, 7, 3, 9, 3);
      panel('#dcecff', 0.5, 0, 3.5, 8, 7, 2.5);
      panel('#3a4fd0', 1.6, 0, -7, 1, 9, 4);
      return room;
    }
    // It is painted twice: the first time without a brush, which only orders the programs. They are translated beside the
    // page, so nothing has to wait for them.
    async studio() {
      const R = this.renderer,
        room = this.room(),
        maker = new T.PMREMGenerator(R),
        render = R.render,
        ordered = new Map();
      R.render = (scene, camera) => {
        const what = scene.material || scene;
        if (!ordered.has(what)) ordered.set(what, R.compileAsync(scene, camera));
      };
      try {
        maker.fromScene(room, 0.035, 0.1, 100).dispose();
      } finally {
        R.render = render;
      }
      await Promise.all(ordered.values());
      this.scene.environment = maker.fromScene(room, 0.035, 0.1, 100).texture;
      maker.dispose();
    }

    /* ---- the material of everything solid
       pic: a picture that lies on the body from above; map: where it is found in the picture (offset, factor per point)
       shade: grey picture of the shadows; self: how much the picture shines by itself; room: how much light it gets from the room; cut: colours of the cut faces
       deep: height of the surface and of the underside; wave: width of a bar, start, height, sharpness of the bright rim */

    solid({
      pic = this.white,
      map = [0, 0, 0, 0],
      shade = this.white,
      self = 0.5,
      cut = ['#32dff5', '#bf85f5'],
      deep = [0, -26],
      wave = [4.4, 0, 0.8, 0.7],
      colour = '#fff',
      rough = 0.42,
      metal = 0.1,
      room = 1,
      bias = -0.7,
    }) {
      const m = new T.MeshStandardMaterial({ color: colour, roughness: rough, metalness: metal });
      const u = {
        uPic: { value: pic },
        uShade: { value: shade },
        uMap: { value: new T.Vector4(...map) },
        uBox: { value: new T.Vector4(-1e5, -1e5, 1e5, 1e5) }, // the cut edges of a block
        uCutA: { value: new T.Color(cut[0]) },
        uCutB: { value: new T.Color(cut[1]) },
        uDeep: { value: new T.Vector2(...deep) },
        uWave: { value: new T.Vector4(...wave) },
        uGlow: { value: 0 },
        uSelf: { value: self },
        uRoom: { value: room },
        uBias: { value: bias },
        uRun: this.run,
      };
      m.userData.u = u;
      m.customProgramCacheKey = () => 'trelva';
      m.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, u);
        s.vertexShader = s.vertexShader
          .replace('#include <common>', '#include <common>' + VERTEX)
          .replace('#include <begin_vertex>', '#include <begin_vertex>\n vPic = pic; vKind = kind; vAt = position;');
        s.fragmentShader = s.fragmentShader
          .replace('#include <common>', '#include <common>' + FRAGMENT)
          .replace(
            '#include <map_fragment>',
            `vec3 picture = texture2D(uPic, vPic * uMap.zw + uMap.xy, uBias).rgb;
             shadow = mix(texture2D(uShade, vPic / vec2(1152.0, 648.0)).r, 1.0, smoothstep(0.18, 0.5, max(picture.r, max(picture.g, picture.b))));
             diffuseColor.rgb *= picture * vKind.x * shadow;`,
          )
          .replace(
            '#include <emissivemap_fragment>',
            `vec2 near = min(vAt.xy - uBox.xy, uBox.zw - vAt.xy);
             totalEmissiveRadiance += diffuseColor.rgb * uSelf + uCutA * exp(-min(near.x, near.y) * 0.4) * uGlow;`,
          )
          .replace('#include <lights_fragment_end>', 'irradiance *= uRoom; radiance *= uRoom;\n#include <lights_fragment_end>')
          .replace(
            '#include <opaque_fragment>',
            `vec3 shine = reflectedLight.indirectSpecular + min(reflectedLight.directSpecular * 0.4, vec3(0.01, 0.02, 0.046)); // never dazzles, dark things stay blue
             outgoingLight = totalDiffuse + shine * shadow * vKind.x + totalEmissiveRadiance;
             vec3 sound = inside(vKind.y > 2.5 ? vPic.x : vKind.y > 1.5 ? vAt.x : vAt.y, vAt.z) + shine * 0.3;
             outgoingLight = mix(outgoingLight, sound, step(0.5, vKind.y));
             #include <opaque_fragment>`,
          );
      };
      return m;
    }

    texture(source, colour = true) {
      const t = new T.Texture(source);
      t.colorSpace = colour ? T.SRGBColorSpace : T.NoColorSpace;
      t.flipY = false;
      t.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
      t.needsUpdate = true;
      this.pictures.push(t);
      return t;
    }

    /* ---- soft shadows and soft light on what lies below. w, h: size of the thing, soft: width of the edge */

    fall({ w = 100, h = 100, soft = 20, dark = 0.5, tint = '#000', light = 0 } = {}) {
      this.fallMaterial ??= new T.RawShaderMaterial({
        glslVersion: T.GLSL3,
        transparent: true,
        depthWrite: false,
        blending: T.CustomBlending,
        blendSrc: T.OneFactor,
        blendDst: T.OneMinusSrcAlphaFactor,
        uniforms: { uSize: { value: new T.Vector4() }, uTint: { value: new T.Vector3() } },
        vertexShader: `
          in vec3 position; uniform mat4 modelViewMatrix, projectionMatrix; uniform vec4 uSize; out vec2 vP;
          void main() { vP = position.xy * (uSize.xy + uSize.z * 5.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(vP, 0.0, 1.0); }`,
        fragmentShader: `
          precision highp float; uniform vec4 uSize; uniform vec3 uTint; in vec2 vP; out vec4 o;
          vec2 rim(vec2 x) { vec2 s = sign(x), a = abs(x); x = 1.0 + (0.278393 + (0.230389 + 0.078108 * a * a) * a) * a; x *= x; return s - s / (x * x); }
          void main() {
            vec2 k = vec2(0.7071 / uSize.z), a = rim((vP + uSize.xy * 0.5) * k), b = rim((vP - uSize.xy * 0.5) * k), c = (a - b) * 0.5;
            o = vec4(uTint, uSize.w) * c.x * c.y;
          }`,
      });
      const m = new T.Mesh((this.square ??= new T.PlaneGeometry(1, 1)), this.fallMaterial.clone()),
        c = new T.Color(tint);
      m.material.uniforms.uSize.value.set(w, h, soft, dark);
      m.material.uniforms.uTint.value.set(c.r, c.g, c.b).multiplyScalar(light);
      m.frustumCulled = false;
      return m;
    }

    /* ---- drawing */

    resize(w, h) {
      this.w = w;
      this.h = h;
      const high = h + this.margin * 2,
        k = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(1e7 / (w * high))) * this.coarse, // at most 10 million pixels
        pw = Math.round(w * k),
        ph = Math.round(high * k);
      if (this.canvas.width !== pw || this.canvas.height !== ph) this.renderer.setSize(pw, ph, false);
      this.canvas.style.width = w + 'px';
      this.canvas.style.height = high + 'px';
    }

    // The window of the camera is the piece of the page under the canvas. An asymmetric frustum keeps the page exactly in
    // place, wherever the eye is. Therefore the canvas can be moved along with the page.
    draw(scroll, eyeX = 0, eyeY = 0) {
      const { w, h, camera: c } = this,
        H = h + this.margin * 2,
        top = scroll - this.margin,
        ex = w * 0.5 + eyeX,
        ey = scroll + h * 0.5 + eyeY,
        ez = this.eye,
        near = ez * 0.45,
        k = near / ez;
      this.canvas.style.transform = `translateY(${top}px)`;
      c.position.set(ex, -ey, ez);
      c.updateMatrix();
      c.updateMatrixWorld(true);
      c.projectionMatrix.makePerspective(-ex * k, (w - ex) * k, (ey - top) * k, (ey - top - H) * k, near, ez + 700);
      c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
      this.renderer.render(this.scene, c);
    }
    get eye() {
      return 720 + 0.42 * Math.min(this.w, 1500);
    }
  }

  window.Stage = Stage;
})();
