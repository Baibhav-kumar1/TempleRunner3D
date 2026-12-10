/**
 * World-Class Live WebGL2 3D Renderer for TEMPLE RELIC
 * Features: 6 procedural material shaders (stone, wood, soil/cliff, animated water, foliage, gold/gem),
 * multi-biome segments (temple ruins, wooden bridges, underground passages, collapsing pathways),
 * rocky cliffs, waterfalls, statues, broken pillars, tropical plants, swinging blades, gems, and falling leaves.
 */
class TempleRenderer3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = canvas.getContext("webgl2", { antialias: true });
    if (!this.gl) throw new Error("WebGL2 is required to play TEMPLE RELIC.");

    this.highQuality = true;
    this.particles = [];
    this.embers = [];
    this.leaves = [];
    this._torchBuf = new Float32Array(9);
    this._zeroVec = [0, 0, 0];
    for (let i = 0; i < 16; i++) {
      this.embers.push({
        ox: (Math.random() - 0.5) * 10,
        oy: 0.4 + Math.random() * 4.5,
        oz: -Math.random() * 32,
        phase: Math.random() * Math.PI * 2,
        speed: 0.6 + Math.random() * 1.2,
      });
    }
    for (let i = 0; i < 12; i++) {
      this.leaves.push({
        ox: (Math.random() - 0.5) * 11,
        oy: 1.5 + Math.random() * 4.5,
        oz: -Math.random() * 28,
        phase: Math.random() * Math.PI * 2,
        fallSpeed: 0.5 + Math.random() * 0.7,
      });
    }

    this._initShaders();
    this._initMeshes();
    this.resize();
    window.addEventListener("resize", () => this.resize());
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
    this.canvas.width = Math.floor(window.innerWidth * dpr);
    this.canvas.height = Math.floor(window.innerHeight * dpr);
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }

  _initShaders() {
    const gl = this.gl;
    const vs = `#version 300 es
    precision highp float;
    layout(location=0) in vec3 aPos;
    layout(location=1) in vec3 aNormal;
    uniform mat4 uProj;
    uniform mat4 uView;
    uniform mat4 uModel;
    out vec3 vWorldPos;
    out vec3 vNormal;
    void main() {
      vec4 wp = uModel * vec4(aPos, 1.0);
      vWorldPos = wp.xyz;
      vNormal = normalize(mat3(uModel) * aNormal);
      gl_Position = uProj * uView * wp;
    }`;

    const fs = `#version 300 es
    precision highp float;
    in vec3 vWorldPos;
    in vec3 vNormal;
    uniform vec3 uColor;
    uniform vec3 uEmissive;
    uniform vec3 uCamPos;
    uniform vec3 uTorchPos[3];
    uniform float uGloss;
    uniform float uMatType; // 0:stone, 1:wood, 2:rock/soil, 3:water, 4:leaves, 5:gold/gem
    uniform float uTime;
    uniform float uNoFog;
    out vec4 fragColor;

    float hash3(vec3 p) {
      p = fract(p * 0.3183099 + 0.1);
      p *= 17.0;
      return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
    }

    void main() {
      vec3 N = normalize(vNormal);
      vec3 V = normalize(uCamPos - vWorldPos);
      vec3 baseCol = uColor;
      float gloss = uGloss;

      if (uMatType < 0.5) {
        // Stone blocks + moss on top faces
        float brick = step(0.93, fract(vWorldPos.x * 0.62)) + step(0.93, fract(vWorldPos.z * 0.55));
        float moss = smoothstep(0.55, 0.90, hash3(floor(vWorldPos * 1.4))) * max(N.y, 0.0);
        float noise = (hash3(floor(vWorldPos * 4.2)) - 0.5) * 0.15;
        baseCol = baseCol * (1.0 + noise - clamp(brick, 0.0, 1.0) * 0.18);
        baseCol = mix(baseCol, vec3(0.16, 0.35, 0.14), moss * 0.40);
      } else if (uMatType < 1.5) {
        // Wood planks & bark grain
        float grain = sin(vWorldPos.x * 16.0 + vWorldPos.z * 3.0) * 0.08 + (hash3(floor(vWorldPos * 6.0)) - 0.5) * 0.12;
        baseCol = baseCol * (1.0 + grain);
      } else if (uMatType < 2.5) {
        // Cliff rock strata & soil
        float strata = sin(vWorldPos.y * 4.5 + hash3(floor(vWorldPos * 0.8)) * 2.0) * 0.12;
        baseCol = baseCol * (1.0 + strata);
      } else if (uMatType < 3.5) {
        // Animated flowing water & waterfall foam
        float flow = sin(vWorldPos.y * 5.0 + uTime * 9.0) * 0.5 + 0.5;
        float ripple = sin(vWorldPos.x * 3.5 + vWorldPos.z * 3.5 - uTime * 5.0) * 0.5 + 0.5;
        float foam = smoothstep(0.76, 1.0, flow * 0.6 + ripple * 0.5);
        baseCol = mix(baseCol, vec3(0.75, 0.95, 0.98), foam * 0.65);
        gloss = 0.92;
      } else if (uMatType < 4.5) {
        // Tropical foliage
        float vein = sin((vWorldPos.x + vWorldPos.z) * 10.0) * 0.09;
        baseCol = baseCol * (1.0 + vein);
      }

      vec3 sunDir = normalize(vec3(0.45, 0.82, 0.35));
      float sunDiff = max(dot(N, sunDir), 0.0);
      float hemi = 0.5 + 0.5 * N.y;
      vec3 skyAmb = mix(vec3(0.15, 0.11, 0.10), vec3(0.38, 0.28, 0.20), hemi);
      vec3 lit = baseCol * (skyAmb + 0.68 * sunDiff) + uEmissive;

      vec3 Hsun = normalize(sunDir + V);
      float specSun = pow(max(dot(N, Hsun), 0.0), 28.0) * gloss * 0.82;
      lit += vec3(1.0, 0.88, 0.62) * specSun;

      for (int i = 0; i < 3; i++) {
        vec3 Lvec = uTorchPos[i] - vWorldPos;
        float d = length(Lvec);
        vec3 L = Lvec / max(d, 0.001);
        float diff = max(dot(N, L), 0.0);
        float att = 1.0 / (1.0 + 0.08 * d + 0.02 * d * d);
        lit += baseCol * vec3(1.0, 0.64, 0.24) * diff * att * 1.65;

        if (gloss > 0.05) {
          vec3 H = normalize(L + V);
          float spec = pow(max(dot(N, H), 0.0), 36.0) * gloss;
          lit += vec3(1.0, 0.76, 0.38) * spec * att * 1.25;
        }
      }

      float rim = pow(1.0 - max(dot(N, V), 0.0), 2.8);
      lit += vec3(0.42, 0.24, 0.12) * rim * 0.42;

      if (uNoFog > 0.5) {
        fragColor = vec4(lit, 1.0);
        return;
      }

      float dist = length(vWorldPos - uCamPos);
      float fog = clamp((dist - 19.0) / 70.0, 0.0, 0.92);
      vec3 fogCol = vec3(0.22, 0.15, 0.11);
      fragColor = vec4(mix(lit, fogCol, fog), 1.0);
    }`;

    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };

    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, vs));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(prog);
    this.prog = prog;

    this.u = {
      proj: gl.getUniformLocation(prog, "uProj"),
      view: gl.getUniformLocation(prog, "uView"),
      model: gl.getUniformLocation(prog, "uModel"),
      color: gl.getUniformLocation(prog, "uColor"),
      emissive: gl.getUniformLocation(prog, "uEmissive"),
      camPos: gl.getUniformLocation(prog, "uCamPos"),
      torchPos: gl.getUniformLocation(prog, "uTorchPos"),
      gloss: gl.getUniformLocation(prog, "uGloss"),
      matType: gl.getUniformLocation(prog, "uMatType"),
      time: gl.getUniformLocation(prog, "uTime"),
      noFog: gl.getUniformLocation(prog, "uNoFog"),
    };
  }

  _uploadMesh(vertices) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    gl.bindVertexArray(null);
    return { vao, count: vertices.length / 6 };
  }

  _initMeshes() {
    this.meshes = {
      box: this._uploadMesh(this._buildBox()),
      sphere: this._uploadMesh(this._buildSphere(16, 12)),
      cylinder: this._uploadMesh(this._buildCylinder(16)),
      cone: this._uploadMesh(this._buildCone(14)),
      torus: this._uploadMesh(this._buildTorus(18, 10, 0.36, 0.14)),
    };
    this.currentShape = null;
  }

  _buildBox() {
    return [
      -0.5,-0.5, 0.5, 0,0,1,  0.5,-0.5, 0.5, 0,0,1,  0.5, 0.5, 0.5, 0,0,1,
      -0.5,-0.5, 0.5, 0,0,1,  0.5, 0.5, 0.5, 0,0,1, -0.5, 0.5, 0.5, 0,0,1,
       0.5,-0.5,-0.5, 0,0,-1, -0.5,-0.5,-0.5, 0,0,-1, -0.5, 0.5,-0.5, 0,0,-1,
       0.5,-0.5,-0.5, 0,0,-1, -0.5, 0.5,-0.5, 0,0,-1,  0.5, 0.5,-0.5, 0,0,-1,
       0.5,-0.5, 0.5, 1,0,0,  0.5,-0.5,-0.5, 1,0,0,  0.5, 0.5,-0.5, 1,0,0,
       0.5,-0.5, 0.5, 1,0,0,  0.5, 0.5,-0.5, 1,0,0,  0.5, 0.5, 0.5, 1,0,0,
      -0.5,-0.5,-0.5,-1,0,0, -0.5,-0.5, 0.5,-1,0,0, -0.5, 0.5, 0.5,-1,0,0,
      -0.5,-0.5,-0.5,-1,0,0, -0.5, 0.5, 0.5,-1,0,0, -0.5, 0.5,-0.5,-1,0,0,
      -0.5, 0.5, 0.5, 0,1,0,  0.5, 0.5, 0.5, 0,1,0,  0.5, 0.5,-0.5, 0,1,0,
      -0.5, 0.5, 0.5, 0,1,0,  0.5, 0.5,-0.5, 0,1,0, -0.5, 0.5,-0.5, 0,1,0,
      -0.5,-0.5,-0.5, 0,-1,0, 0.5,-0.5,-0.5, 0,-1,0,  0.5,-0.5, 0.5, 0,-1,0,
      -0.5,-0.5,-0.5, 0,-1,0, 0.5,-0.5, 0.5, 0,-1,0, -0.5,-0.5, 0.5, 0,-1,0,
    ];
  }

  _buildSphere(segU, segV) {
    const out = [];
    const pushV = (u, v) => {
      const phi = u * Math.PI * 2, theta = v * Math.PI;
      const x = Math.sin(theta) * Math.cos(phi) * 0.5;
      const y = Math.cos(theta) * 0.5;
      const z = Math.sin(theta) * Math.sin(phi) * 0.5;
      out.push(x, y, z, Math.sin(theta) * Math.cos(phi), Math.cos(theta), Math.sin(theta) * Math.sin(phi));
    };
    for (let iv = 0; iv < segV; iv++) {
      const v0 = iv / segV, v1 = (iv + 1) / segV;
      for (let iu = 0; iu < segU; iu++) {
        const u0 = iu / segU, u1 = (iu + 1) / segU;
        pushV(u0, v0); pushV(u1, v0); pushV(u1, v1);
        pushV(u0, v0); pushV(u1, v1); pushV(u0, v1);
      }
    }
    return out;
  }

  _buildCylinder(segs) {
    const out = [];
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const x0 = c0 * 0.5, z0 = s0 * 0.5, x1 = c1 * 0.5, z1 = s1 * 0.5;
      out.push(x0, -0.5, z0, c0, 0, s0, x1, -0.5, z1, c1, 0, s1, x1, 0.5, z1, c1, 0, s1);
      out.push(x0, -0.5, z0, c0, 0, s0, x1, 0.5, z1, c1, 0, s1, x0, 0.5, z0, c0, 0, s0);
      out.push(0, 0.5, 0, 0, 1, 0, x0, 0.5, z0, 0, 1, 0, x1, 0.5, z1, 0, 1, 0);
      out.push(0, -0.5, 0, 0, -1, 0, x1, -0.5, z1, 0, -1, 0, x0, -0.5, z0, 0, -1, 0);
    }
    return out;
  }

  _buildCone(segs) {
    const out = [];
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const cm = Math.cos((a0 + a1) * 0.5), sm = Math.sin((a0 + a1) * 0.5);
      out.push(c0 * 0.5, -0.5, s0 * 0.5, c0, 0.45, s0, c1 * 0.5, -0.5, s1 * 0.5, c1, 0.45, s1, 0, 0.5, 0, cm, 0.45, sm);
      out.push(0, -0.5, 0, 0, -1, 0, c1 * 0.5, -0.5, s1 * 0.5, 0, -1, 0, c0 * 0.5, -0.5, s0 * 0.5, 0, -1, 0);
    }
    return out;
  }

  _buildTorus(majorSegs, minorSegs, R, r) {
    const out = [];
    const vert = (u, v) => {
      const a = u * Math.PI * 2, b = v * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
      return [(R + r * cb) * ca, r * sb, (R + r * cb) * sa, cb * ca, sb, cb * sa];
    };
    for (let i = 0; i < majorSegs; i++) {
      const u0 = i / majorSegs, u1 = (i + 1) / majorSegs;
      for (let j = 0; j < minorSegs; j++) {
        const v0 = j / minorSegs, v1 = (j + 1) / minorSegs;
        const p00 = vert(u0, v0), p10 = vert(u1, v0), p11 = vert(u1, v1), p01 = vert(u0, v1);
        out.push(...p00, ...p10, ...p11, ...p00, ...p11, ...p01);
      }
    }
    return out;
  }

  spawnParticles(x, y, z, color, count = 10) {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x, y, z,
        vx: (Math.random() - 0.5) * 4.5,
        vy: 1.5 + Math.random() * 3.8,
        vz: (Math.random() - 0.5) * 4.5,
        life: 0.45 + Math.random() * 0.25,
        color,
      });
    }
  }

  updateParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy -= 9.5 * dt;
      p.life -= dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }
  }

  _draw(shape, x, y, z, sx, sy, sz, yaw, pitch, roll, color, emissive = this._zeroVec, gloss = 0.08, matType = 0.0, noFog = 0.0) {
    const gl = this.gl;
    const mesh = this.meshes[shape] || this.meshes.box;
    if (this.currentShape !== shape) {
      gl.bindVertexArray(mesh.vao);
      this.currentShape = shape;
    }
    const model = _composeMatrix(x, y, z, sx, sy, sz, yaw, pitch, roll);
    gl.uniformMatrix4fv(this.u.model, false, model);
    gl.uniform3fv(this.u.color, color);
    gl.uniform3fv(this.u.emissive, emissive);
    gl.uniform1f(this.u.gloss, gloss);
    gl.uniform1f(this.u.matType, matType);
    gl.uniform1f(this.u.noFog, noFog);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
  }

  _drawShadow(x, y, z, radius) {
    if (y < -0.2) return;
    const scale = Math.max(0.25, radius * Math.max(0.35, 1.0 - y * 0.22));
    this._draw("cylinder", x, 0.015, z, scale, 0.02, scale, 0, 0, 0, [0.04, 0.03, 0.02], [0, 0, 0], 0, 5);
  }

  _localToWorld(bx, by, bz, yaw, lx, ly, lz) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    return { x: bx + c * lx + s * lz, y: by + ly, z: bz - s * lx + c * lz };
  }

  renderScene({ camPos, camTarget, fovDeg, segments, playerWorld, guardianWorld, skinPalette, timeSec, shieldActive, boostActive, showMenuCenter }) {
    const gl = this.gl;
    gl.clearColor(0.22, 0.15, 0.11, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);

    gl.useProgram(this.prog);
    this.currentShape = null;

    const aspect = this.canvas.width / Math.max(1, this.canvas.height);
    const proj = _perspective((fovDeg * Math.PI) / 180, aspect, 0.1, 140.0);
    const view = _lookAt(camPos, camTarget, [0, 1, 0]);

    gl.uniformMatrix4fv(this.u.proj, false, proj);
    gl.uniformMatrix4fv(this.u.view, false, view);
    gl.uniform3fv(this.u.camPos, camPos);
    gl.uniform1f(this.u.time, timeSec);

    const flicker = 0.22 * Math.sin(timeSec * 15);
    const torches = this._torchBuf;
    torches[0] = playerWorld.x;
    torches[1] = playerWorld.y + 3.0 + flicker;
    torches[2] = playerWorld.z;
    torches[3] = playerWorld.x - Math.sin(playerWorld.yaw) * 10;
    torches[4] = 3.2;
    torches[5] = playerWorld.z - Math.cos(playerWorld.yaw) * 10;
    torches[6] = playerWorld.x - Math.sin(playerWorld.yaw) * 22;
    torches[7] = 3.2 - flicker;
    torches[8] = playerWorld.z - Math.cos(playerWorld.yaw) * 22;
    gl.uniform3fv(this.u.torchPos, torches);

    if (this.highQuality) {
      this._renderLiveBackdrop(playerWorld, timeSec);
    }

    for (const seg of segments) {
      this._renderSegment(seg, timeSec);
    }

    this._renderExplorer(playerWorld, skinPalette, timeSec, shieldActive, boostActive);

    if (guardianWorld.visible) {
      this._renderDemonCreature(guardianWorld, timeSec, 1.0);
      if (guardianWorld.packSpread > 0) {
        const leftG = this._localToWorld(guardianWorld.x, 0, guardianWorld.z, guardianWorld.yaw, -1.25, 0, 0.85);
        const rightG = this._localToWorld(guardianWorld.x, 0, guardianWorld.z, guardianWorld.yaw, 1.25, 0, 0.85);
        this._renderDemonCreature({ x: leftG.x, y: 0, z: leftG.z, yaw: guardianWorld.yaw, strideOffset: 1.8 }, timeSec, 0.80);
        this._renderDemonCreature({ x: rightG.x, y: 0, z: rightG.z, yaw: guardianWorld.yaw, strideOffset: 3.4 }, timeSec, 0.80);
      }
    }

    if (this.highQuality && !showMenuCenter) {
      this._renderAtmosphereParticles(playerWorld, timeSec);
    } else if (this.highQuality) {
      this._renderAtmosphereParticles(playerWorld, timeSec);
    }

    for (const p of this.particles) {
      const s = 0.16 * Math.max(0.2, p.life * 2);
      this._draw("sphere", p.x, p.y, p.z, s, s, s, 0, 0, 0, p.color, p.color, 0.4, 5);
    }
  }

  _renderLiveBackdrop(pw, timeSec) {
    const fwdX = -Math.sin(pw.yaw), fwdZ = -Math.cos(pw.yaw);
    const rgtX = Math.cos(pw.yaw), rgtZ = -Math.sin(pw.yaw);
    const sunX = pw.x + fwdX * 76 + rgtX * 14;
    const sunZ = pw.z + fwdZ * 76 + rgtZ * 14;
    this._draw("sphere", sunX, 24, sunZ, 14, 14, 14, 0, 0, 0, [1.0, 0.68, 0.28], [0.95, 0.56, 0.20], 0, 5, 1.0);

    for (const side of [-28, 30]) {
      const px = pw.x + fwdX * 68 + rgtX * side;
      const pz = pw.z + fwdZ * 68 + rgtZ * side;
      this._draw("cone", px, 4.5, pz, 24, 24, 24, 0.78, 0, 0, [0.17, 0.14, 0.11], [0.06, 0.04, 0.02], 0, 2, 0.35);
    }

    // Flowing emerald gorge river below
    this._draw("box", pw.x + fwdX * 18, -9.5, pw.z + fwdZ * 18, 95, 0.3, 105, pw.yaw, 0, 0, [0.08, 0.32, 0.34], [0.02, 0.08, 0.10], 0.9, 3, 0.15);
  }

  _renderAtmosphereParticles(pw, timeSec) {
    const fwdX = -Math.sin(pw.yaw), fwdZ = -Math.cos(pw.yaw);
    const rgtX = Math.cos(pw.yaw), rgtZ = -Math.sin(pw.yaw);

    // Floating golden torch embers / fireflies
    for (const e of this.embers) {
      const fx = pw.x + fwdX * (-e.oz) + rgtX * (e.ox + Math.sin(timeSec * e.speed + e.phase) * 0.6);
      const fz = pw.z + fwdZ * (-e.oz) + rgtZ * (e.ox + Math.sin(timeSec * e.speed + e.phase) * 0.6);
      const fy = e.oy + Math.sin(timeSec * 2.2 + e.phase) * 0.45;
      const pulse = 0.07 + 0.04 * Math.sin(timeSec * 6 + e.phase);
      this._draw("sphere", fx, fy, fz, pulse, pulse, pulse, 0, 0, 0, [1.0, 0.85, 0.35], [1.0, 0.72, 0.15], 0, 5);
    }

    // Drifting falling jungle leaves
    for (const lf of this.leaves) {
      const cycle = ((timeSec * lf.fallSpeed + lf.phase) % 5.0) / 5.0;
      const fy = 5.2 - cycle * 5.0;
      const sway = Math.sin(timeSec * 2.5 + lf.phase) * 0.9;
      const lx = pw.x + fwdX * (-lf.oz) + rgtX * (lf.ox + sway);
      const lz = pw.z + fwdZ * (-lf.oz) + rgtZ * (lf.ox + sway);
      this._draw("box", lx, fy, lz, 0.18, 0.03, 0.12, timeSec * 2 + lf.phase, Math.sin(timeSec * 3), 0.4, [0.22, 0.48, 0.18], [0, 0, 0], 0.1, 4);
    }
  }

  _segToWorld(seg, laneX, localZ) {
    const dir = seg.dirIndex;
    const fwd = [[0, -1], [1, 0], [0, 1], [-1, 0]][dir];
    const rgt = [[1, 0], [0, 1], [-1, 0], [0, -1]][dir];
    return {
      x: seg.originX + fwd[0] * localZ + rgt[0] * laneX,
      z: seg.originZ + fwd[1] * localZ + rgt[1] * laneX,
      yaw: -dir * (Math.PI / 2),
    };
  }

  _drawStatue(x, y, z, yaw, stone, gold) {
    this._draw("box", x, y + 0.6, z, 1.4, 1.2, 1.4, yaw, 0, 0, stone, [0, 0, 0], 0.06, 0);
    this._draw("cylinder", x, y + 1.85, z, 0.95, 1.4, 0.95, yaw, 0, 0, stone, [0, 0, 0], 0.08, 0);
    this._draw("sphere", x, y + 2.85, z, 0.85, 0.85, 0.85, yaw, 0, 0, stone, [0, 0, 0], 0.1, 0);
    this._draw("torus", x, y + 3.15, z, 0.9, 0.9, 0.9, yaw, Math.PI / 2, 0, gold, [0.25, 0.18, 0.02], 0.85, 5);
  }

  _drawTropicalPlant(x, y, z, timeSec, leavesCol) {
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const sway = Math.sin(timeSec * 2.0 + i) * 0.08;
      this._draw("cone", x, y + 0.35, z, 0.32, 1.15, 0.18, a, 0.9 + sway, 0, leavesCol, [0, 0, 0], 0.08, 4);
    }
  }

  _renderSegment(seg, timeSec) {
    const stone = [0.50, 0.42, 0.31];
    const darkStone = [0.28, 0.24, 0.20];
    const wood = [0.40, 0.24, 0.13];
    const cliff = [0.34, 0.26, 0.20];
    const moss = [0.18, 0.40, 0.16];
    const gold = [0.95, 0.78, 0.22];
    const yaw = -seg.dirIndex * (Math.PI / 2);

    // Track Surface by Biome & Segment Type
    if (seg.type === "gap") {
      const beforeLen = seg.gapStart;
      const afterLen = seg.length - seg.gapEnd;
      const p1 = this._segToWorld(seg, 0, beforeLen * 0.5);
      this._draw("box", p1.x, -0.35, p1.z, 5.2, 0.7, beforeLen, yaw, 0, 0, stone, [0,0,0], 0.06, 0);
      const p2 = this._segToWorld(seg, 0, seg.gapEnd + afterLen * 0.5);
      this._draw("box", p2.x, -0.35, p2.z, 5.2, 0.7, afterLen, yaw, 0, 0, stone, [0,0,0], 0.06, 0);
    } else if (seg.type === "collapsing") {
      // Safe entry/exit + collapsing middle lanes!
      const pEntry = this._segToWorld(seg, 0, 2.5);
      this._draw("box", pEntry.x, -0.35, pEntry.z, 5.2, 0.7, 5.0, yaw, 0, 0, stone, [0,0,0], 0.06, 0);
      const pExit = this._segToWorld(seg, 0, 17.5);
      this._draw("box", pExit.x, -0.35, pExit.z, 5.2, 0.7, 5.0, yaw, 0, 0, stone, [0,0,0], 0.06, 0);
      for (const lane of [-1, 0, 1]) {
        const drop = lane === seg.collapseSafeLane ? 0 : seg.collapseAmount;
        const pMid = this._segToWorld(seg, lane * 1.65, 10.0);
        const col = lane === seg.collapseSafeLane ? stone : [0.48, 0.30, 0.24];
        this._draw("box", pMid.x, -0.35 - drop, pMid.z, 1.60, 0.7, 10.0, yaw, drop * 0.08, 0, col, [0,0,0], 0.06, 0);
      }
    } else if (seg.biome === "wooden_bridge" || seg.type === "narrow_bridge") {
      const width = seg.type === "narrow_bridge" ? 2.2 : 5.0;
      // Wooden plank slats & rope rail posts
      for (let z = 0.6; z < seg.length; z += 1.1) {
        const p = this._segToWorld(seg, 0, z);
        this._draw("box", p.x, -0.18, p.z, width, 0.28, 0.92, yaw, 0, 0, wood, [0,0,0], 0.08, 1);
      }
      if (seg.type !== "narrow_bridge") {
        const lRail = this._segToWorld(seg, -2.5, seg.length * 0.5);
        const rRail = this._segToWorld(seg, 2.5, seg.length * 0.5);
        this._draw("box", lRail.x, 0.65, lRail.z, 0.14, 0.14, seg.length, yaw, 0, 0, wood, [0,0,0], 0.05, 1);
        this._draw("box", rRail.x, 0.65, rRail.z, 0.14, 0.14, seg.length, yaw, 0, 0, wood, [0,0,0], 0.05, 1);
      }
    } else {
      const mid = this._segToWorld(seg, 0, seg.length * 0.5);
      const floorCol = seg.biome === "underground" ? darkStone : stone;
      this._draw("box", mid.x, -0.35, mid.z, 5.2, 0.7, seg.length, yaw, 0, 0, floorCol, [0,0,0], 0.06, 0);
      const lRail = this._segToWorld(seg, -2.58, seg.length * 0.5);
      const rRail = this._segToWorld(seg, 2.58, seg.length * 0.5);
      this._draw("box", lRail.x, 0.25, lRail.z, 0.42, 0.65, seg.length, yaw, 0, 0, darkStone, [0,0,0], 0.06, 0);
      this._draw("box", rRail.x, 0.25, rRail.z, 0.42, 0.65, seg.length, yaw, 0, 0, darkStone, [0,0,0], 0.06, 0);

      // Underground Passage Ceiling & Vault Ribs
      if (seg.biome === "underground") {
        this._draw("box", mid.x, 4.4, mid.z, 6.2, 0.6, seg.length, yaw, 0, 0, darkStone, [0,0,0], 0.04, 2);
        this._draw("box", lRail.x - 0.3, 2.2, lRail.z, 0.5, 4.4, seg.length, yaw, 0, 0, darkStone, [0,0,0], 0.04, 2);
        this._draw("box", rRail.x + 0.3, 2.2, rRail.z, 0.5, 4.4, seg.length, yaw, 0, 0, darkStone, [0,0,0], 0.04, 2);
      }
    }

    // Rocky Cliffs & Cascading Waterfalls
    if (seg.hasWaterfall && this.highQuality) {
      const wfSide = seg.waterfallSide * 7.8;
      const wfp = this._segToWorld(seg, wfSide, seg.length * 0.5);
      this._draw("box", wfp.x, 0.0, wfp.z, 4.5, 16.0, 9.5, yaw, 0, 0, cliff, [0,0,0], 0.04, 2);
      const stream = this._segToWorld(seg, seg.waterfallSide * 5.2, seg.length * 0.5);
      this._draw("box", stream.x, -1.5, stream.z, 0.4, 15.5, 3.2, yaw, 0, 0, [0.18, 0.68, 0.78], [0.06, 0.22, 0.26], 0.9, 3);
      // Waterfall splash foam cloud at bottom
      this._draw("sphere", stream.x, -8.5, stream.z, 3.8, 1.4, 3.8, 0, 0, 0, [0.78, 0.94, 0.98], [0.2, 0.3, 0.32], 0.4, 3);
    }

    // Pillars, Broken Ruins, Statues, Torches, Tropical Plants
    for (let z = 3; z < seg.length - 1.5; z += 8) {
      if (seg.type !== "turn_left" && seg.type !== "turn_right" && seg.type !== "t_junction") {
        for (const side of [-2.9, 2.9]) {
          const p = this._segToWorld(seg, side, z);
          const broken = (seg.id + Math.floor(z)) % 5 === 0 && seg.biome !== "underground";
          if (broken) {
            this._draw("cylinder", p.x, 1.0, p.z, 0.74, 2.0, 0.74, yaw, 0.18, 0.12, stone, [0,0,0], 0.08, 0);
          } else {
            this._draw("cylinder", p.x, 2.0, p.z, 0.74, 4.0, 0.74, yaw, 0, 0, stone, [0,0,0], 0.1, 0);
            this._draw("box", p.x, 4.05, p.z, 1.04, 0.4, 1.04, yaw, 0, 0, moss, [0,0,0], 0.05, 4);
          }
          this._draw("box", p.x, 0.25, p.z, 0.96, 0.5, 0.96, yaw, 0, 0, darkStone, [0,0,0], 0.05, 0);

          if (this.highQuality && seg.biome !== "wooden_bridge") {
            const runeX = side < 0 ? side + 0.36 : side - 0.36;
            const rp = this._segToWorld(seg, runeX, z);
            this._draw("box", rp.x, 1.45, rp.z, 0.08, 0.75, 0.18, yaw, 0, 0, [0.2, 0.95, 0.72], [0.1, 0.55, 0.42]);
          }

          // Torch Sconce + Flame
          const sx = side < 0 ? side + 0.55 : side - 0.55;
          const tp = this._segToWorld(seg, sx, z);
          this._draw("cone", tp.x, 2.25, tp.z, 0.34, 0.42, 0.34, yaw, Math.PI, 0, darkStone);
          const flk = 0.10 * Math.sin(timeSec * 19 + z);
          this._draw("cone", tp.x, 2.65 + flk * 0.4, tp.z, 0.26, 0.52 + flk, 0.26, yaw, 0, 0, [1.0, 0.55, 0.1], [0.95, 0.42, 0.04], 0.2, 5);

          if (this.highQuality && !broken) {
            const sway = Math.sin(timeSec * 2.2 + z + side) * 0.18;
            this._draw("cylinder", tp.x, 3.6, tp.z, 0.06, 1.2, 0.06, yaw, sway, 0, moss, [0,0,0], 0.04, 4);
          }
        }

        if (seg.biome !== "underground") {
          const treeSide = (Math.floor(z) % 2 === 0 ? -1 : 1) * 6.5;
          const tr = this._segToWorld(seg, treeSide, z + 2);
          this._draw("cylinder", tr.x, 1.8, tr.z, 0.9, 9.0, 0.9, 0, 0, 0, wood, [0,0,0], 0.02, 1);
          this._draw("sphere", tr.x, 6.2, tr.z, 4.8, 3.3, 4.8, 0, 0, 0, [0.14, 0.34, 0.14], [0,0,0], 0.06, 4);

          if (this.highQuality) {
            const plant = this._segToWorld(seg, -3.5, z + 1);
            this._drawTropicalPlant(plant.x, 0.2, plant.z, timeSec, moss);
          }
        }
      }
    }

    if (seg.hasStatue && this.highQuality) {
      const st = this._segToWorld(seg, -3.9, 10.0);
      this._drawStatue(st.x, 0.0, st.z, yaw, stone, gold);
    }

    if (seg.type === "turn_left" || seg.type === "turn_right" || seg.type === "t_junction") {
      const mid = this._segToWorld(seg, 0, seg.length * 0.5);
      this._draw("box", mid.x, 0.05, mid.z, 3.0, 0.1, 1.4, yaw, 0, 0, gold, [0.25, 0.15, 0.02], 0.4, 5);
    }

    // Obstacles
    for (const ob of seg.obstacles) {
      if (ob.kind === "swing_blade") {
        const pivot = this._segToWorld(seg, 0, ob.localZ);
        const swingAngle = Math.sin(timeSec * 2.8 + ob.phase) * 0.95;
        const bx = Math.sin(swingAngle) * 1.95;
        const by = 3.2 - Math.cos(swingAngle) * 2.05;
        const bladePos = this._segToWorld(seg, bx, ob.localZ);
        this._draw("box", pivot.x, 3.3, pivot.z, 5.0, 0.24, 0.32, yaw, 0, 0, darkStone, [0,0,0], 0.1, 0);
        this._draw("cylinder", (pivot.x + bladePos.x) * 0.5, (3.2 + by) * 0.5, (pivot.z + bladePos.z) * 0.5, 0.08, 2.0, 0.08, yaw, 0, swingAngle, darkStone);
        this._draw("box", bladePos.x, by, bladePos.z, 1.15, 0.65, 0.18, yaw, 0, swingAngle, [0.78, 0.80, 0.84], [0.1, 0.08, 0.08], 0.9, 5);
        continue;
      }

      const p = this._segToWorld(seg, ob.lane * 1.45, ob.localZ);
      if (ob.kind === "low_log") {
        this._drawShadow(p.x, 0, p.z, 1.25);
        this._draw("cylinder", p.x, 0.46, p.z, 0.62, 1.38, 0.62, yaw, 0, Math.PI / 2, wood, [0,0,0], 0.05, 1);
        this._draw("sphere", p.x, 0.72, p.z, 0.85, 0.24, 0.48, yaw, 0, 0, moss, [0,0,0], 0.04, 4);
      } else if (ob.kind === "rock") {
        this._drawShadow(p.x, 0, p.z, 1.25);
        this._draw("sphere", p.x, 0.75, p.z, 1.25, 1.35, 1.15, yaw + 0.4, 0.2, 0.1, cliff, [0,0,0], 0.06, 2);
      } else if (ob.kind === "fire_totem") {
        this._drawShadow(p.x, 0, p.z, 0.95);
        this._draw("cylinder", p.x, 0.52, p.z, 0.75, 1.05, 0.75, yaw, 0, 0, darkStone, [0,0,0], 0.1, 0);
        this._draw("cone", p.x, 1.28, p.z, 0.56, 0.65, 0.56, yaw, 0, 0, [1.0, 0.42, 0.08], [0.95, 0.32, 0.02], 0.2, 5);
      } else if (ob.kind === "high_arch") {
        this._draw("box", p.x, 2.05, p.z, 1.50, 1.25, 0.68, yaw, 0, 0, stone, [0,0,0], 0.05, 0);
        this._draw("cone", p.x, 1.30, p.z, 0.34, 0.36, 0.34, yaw, Math.PI, 0, [0.65, 0.20, 0.12], [0.2, 0.03, 0.01]);
      } else if (ob.kind === "pillar") {
        this._drawShadow(p.x, 0, p.z, 1.35);
        this._draw("cylinder", p.x, 1.75, p.z, 1.05, 3.5, 1.05, yaw, 0, 0, stone, [0,0,0], 0.08, 0);
        this._draw("torus", p.x, 0.35, p.z, 1.35, 1.35, 1.35, yaw, Math.PI / 2, 0, darkStone, [0,0,0], 0.05, 0);
      }
    }

    // Gold Coins
    for (const c of seg.coins) {
      if (c.collected) continue;
      const p = this._segToWorld(seg, c.lane * 1.45, c.localZ);
      const bob = Math.sin(timeSec * 5 + c.localZ) * 0.10;
      const spin = timeSec * 4.2 + c.localZ;
      this._drawShadow(p.x, 0.6 + c.yOffset, p.z, 0.45);
      this._draw("torus", p.x, 0.88 + c.yOffset + bob, p.z, 0.68, 0.68, 0.68, spin, Math.PI / 2, 0, [1.0, 0.84, 0.20], [0.46, 0.30, 0.02], 0.94, 5);
      this._draw("cylinder", p.x, 0.88 + c.yOffset + bob, p.z, 0.36, 0.10, 0.36, spin, Math.PI / 2, 0, [1.0, 0.92, 0.38], [0.35, 0.24, 0.02], 0.96, 5);
    }

    // Glowing Gems
    for (const g of seg.gems) {
      if (g.collected) continue;
      const p = this._segToWorld(seg, g.lane * 1.45, g.localZ);
      const bob = Math.sin(timeSec * 4.5 + g.localZ) * 0.14;
      const spin = timeSec * 3.0;
      this._drawShadow(p.x, 0.8 + g.yOffset, p.z, 0.55);
      this._draw("cone", p.x, 1.15 + g.yOffset + bob, p.z, 0.44, 0.44, 0.44, spin, 0, 0, [0.18, 0.95, 0.85], [0.10, 0.58, 0.50], 0.98, 5);
      this._draw("cone", p.x, 0.73 + g.yOffset + bob, p.z, 0.44, 0.44, 0.44, spin, Math.PI, 0, [0.18, 0.95, 0.85], [0.10, 0.58, 0.50], 0.98, 5);
    }

    // Power-ups
    for (const pu of seg.powerups) {
      if (pu.collected) continue;
      const p = this._segToWorld(seg, pu.lane * 1.45, pu.localZ);
      const bob = Math.sin(timeSec * 4) * 0.16;
      const col =
        pu.kind === "magnet" ? [1.0, 0.25, 0.30] :
        pu.kind === "shield" ? [0.20, 0.95, 0.72] :
        [1.0, 0.85, 0.18];
      this._drawShadow(p.x, 0.8, p.z, 0.65);
      this._draw("sphere", p.x, 1.08 + bob, p.z, 0.48, 0.48, 0.48, 0, 0, 0, col, col.map((v) => v * 0.6), 0.92, 5);
      this._draw("torus", p.x, 1.08 + bob, p.z, 0.85, 0.85, 0.85, timeSec * 3, timeSec * 2, 0, col, col.map((v) => v * 0.4), 0.85, 5);
    }
  }

  _renderExplorer(pw, skin, timeSec, shieldActive, boostActive) {
    const { x, y, z, yaw, roll, slideBlend = 0, grounded, runPhase, falling = false } = pw;
    const s = slideBlend;
    const stride = falling ? Math.sin(timeSec * 20) : grounded ? Math.sin(runPhase) : 0.75;
    const bounce = grounded ? Math.abs(Math.cos(runPhase)) * 0.08 * (1 - s) : 0;
    const twist = grounded ? Math.sin(runPhase) * 0.14 * (1 - s) : 0;
    const bodyLean = falling ? -0.45 : 0.24 * (1 - s) - 1.12 * s;
    const baseY = y + bounce * 0.8 - 0.38 * s;

    this._drawShadow(x, y, z, 0.85);

    const shirt = skin.shirt;
    const pants = skin.pants;
    const skinCol = [0.88, 0.70, 0.56];
    const bootCol = [0.20, 0.13, 0.09];
    const scarfCol = [0.88, 0.22, 0.16];
    const packCol = boostActive ? [1.0, 0.65, 0.15] : [0.42, 0.25, 0.12];
    const em = boostActive ? [0.45, 0.22, 0.02] : [0, 0, 0];

    const pelvis = this._localToWorld(x, baseY, z, yaw, 0, 0.84, 0);
    this._draw("sphere", pelvis.x, pelvis.y, pelvis.z, 0.38, 0.28, 0.26, yaw + twist * 0.5, bodyLean, roll, pants);

    const chest = this._localToWorld(x, baseY, z, yaw, 0, 1.15 - 0.18 * s, -0.06 + 0.34 * s);
    this._draw("cylinder", chest.x, chest.y, chest.z, 0.44, 0.52, 0.28, yaw + twist, bodyLean, roll, shirt, em, 0.18);

    const head = this._localToWorld(x, baseY, z, yaw, 0, 1.58 - 0.42 * s, -0.14 + 0.66 * s);
    this._draw("sphere", head.x, head.y, head.z, 0.34, 0.36, 0.34, yaw + twist * 0.3, bodyLean * 0.28, roll, skinCol, [0,0,0], 0.22);
    this._draw("cylinder", head.x, head.y + 0.12, head.z, 0.56, 0.04, 0.56, yaw, bodyLean * 0.2, roll, skin.accent);
    this._draw("cylinder", head.x, head.y + 0.21, head.z, 0.32, 0.18, 0.32, yaw, bodyLean * 0.2, roll, skin.accent);

    const scarfTail = this._localToWorld(x, baseY, z, yaw, Math.sin(timeSec * 16) * 0.08, 1.40 - 0.35 * s, 0.22 + 0.25 * s);
    this._draw("box", scarfTail.x, scarfTail.y, scarfTail.z, 0.14, 0.10, 0.58, yaw, 0.18 + Math.sin(timeSec * 22) * 0.2, roll, scarfCol);

    const pack = this._localToWorld(x, baseY, z, yaw, 0, 1.16 - 0.24 * s, 0.22 + 0.28 * s);
    this._draw("box", pack.x, pack.y, pack.z, 0.32, 0.40, 0.18, yaw + twist, bodyLean, roll, packCol, em);

    for (const side of [-1, 1]) {
      const armAng = falling ? -2.2 + stride * 0.5 * side : stride * side * 0.92 * (1 - s) - 0.65 * s;
      const sh = this._localToWorld(x, baseY, z, yaw, side * 0.28, 1.30 - 0.26 * s, -0.08 + 0.40 * s);
      this._draw("sphere", sh.x, sh.y, sh.z, 0.16, 0.16, 0.16, yaw, 0, 0, shirt);
      const uArm = this._localToWorld(x, baseY, z, yaw, side * 0.31, 1.14 - 0.22 * s, -0.08 + 0.34 * s + Math.sin(armAng) * 0.14);
      this._draw("cylinder", uArm.x, uArm.y, uArm.z, 0.13, 0.32, 0.13, yaw, armAng, roll, shirt);
      const hand = this._localToWorld(x, baseY, z, yaw, side * 0.31, 0.94 - 0.12 * s, -0.20 + 0.30 * s + Math.sin(armAng) * 0.26);
      this._draw("sphere", hand.x, hand.y, hand.z, 0.12, 0.12, 0.12, yaw, 0, 0, skinCol);

      const legSwing = stride * side;
      const hipAng = legSwing * 0.95 * (1 - s) + (side === 1 ? -1.2 : 0.3) * s;
      const kneeBend = Math.max(0, -legSwing) * 0.75 * (1 - s);
      const thigh = this._localToWorld(x, baseY, z, yaw, side * 0.14, 0.62 - 0.06 * s, Math.sin(hipAng) * 0.15 - 0.18 * s);
      this._draw("cylinder", thigh.x, thigh.y, thigh.z, 0.17, 0.38, 0.17, yaw, hipAng, 0, pants);
      const knee = this._localToWorld(x, baseY, z, yaw, side * 0.14, 0.44 - 0.12 * s, Math.sin(hipAng) * 0.24 - 0.30 * s);
      this._draw("sphere", knee.x, knee.y, knee.z, 0.15, 0.15, 0.15, yaw, 0, 0, pants);
      const shin = this._localToWorld(x, baseY, z, yaw, side * 0.14, 0.28 - 0.02 * s, Math.sin(hipAng) * 0.26 + kneeBend * 0.18 - 0.45 * s);
      this._draw("cylinder", shin.x, shin.y, shin.z, 0.14, 0.36, 0.14, yaw, hipAng - kneeBend, 0, pants);
      const boot = this._localToWorld(x, baseY, z, yaw, side * 0.14, 0.10 + 0.08 * s, Math.sin(hipAng) * 0.30 + kneeBend * 0.22 - 0.06 - 0.56 * s);
      this._draw("box", boot.x, boot.y, boot.z, 0.16, 0.14, 0.26, yaw, (hipAng - kneeBend) * 0.4, 0, bootCol);
    }

    if (shieldActive) {
      this._draw("torus", x, baseY + 1.0, z, 1.55, 1.55, 1.55, timeSec * 3.5, Math.PI / 2, timeSec * 1.8, [0.22, 0.95, 0.72], [0.08, 0.38, 0.28], 0.85, 5);
    }
  }

  _renderDemonCreature(gw, timeSec, scale = 1.0) {
    const { x, y, z, yaw, strideOffset = 0 } = gw;
    const t = timeSec * 15 + strideOffset;
    const stride = Math.sin(t);
    const bounce = Math.abs(Math.cos(t)) * 0.15 * scale;
    const twist = Math.sin(t) * 0.15;

    this._drawShadow(x, 0, z, 1.25 * scale);

    const hide = [0.11, 0.09, 0.11];
    const muscle = [0.20, 0.12, 0.12];
    const bone = [0.78, 0.70, 0.58];
    const eyes = [1.0, 0.20, 0.08];

    const torso = this._localToWorld(x, y + bounce, z, yaw, 0, 1.22 * scale, 0);
    this._draw("sphere", torso.x, torso.y, torso.z, 0.94 * scale, 0.86 * scale, 0.84 * scale, yaw + twist, 0.42, 0, hide, [0.06, 0.01, 0.01], 0.28, 2);

    const waist = this._localToWorld(x, y + bounce, z, yaw, 0, 0.86 * scale, 0.26 * scale);
    this._draw("sphere", waist.x, waist.y, waist.z, 0.56 * scale, 0.52 * scale, 0.56 * scale, yaw, 0.2, 0, muscle);

    const skull = this._localToWorld(x, y + bounce, z, yaw, 0, 1.58 * scale, -0.42 * scale);
    this._draw("sphere", skull.x, skull.y, skull.z, 0.62 * scale, 0.58 * scale, 0.66 * scale, yaw + twist * 0.4, 0.15, 0, hide, [0.05, 0.01, 0.01], 0.32);

    const snout = this._localToWorld(x, y + bounce, z, yaw, 0, 1.48 * scale, -0.68 * scale);
    this._draw("box", snout.x, snout.y, snout.z, 0.38 * scale, 0.26 * scale, 0.36 * scale, yaw, 0.12, 0, muscle);

    for (const side of [-1, 1]) {
      const eye = this._localToWorld(x, y + bounce, z, yaw, side * 0.14 * scale, 1.64 * scale, -0.70 * scale);
      this._draw("sphere", eye.x, eye.y, eye.z, 0.11 * scale, 0.08 * scale, 0.10 * scale, yaw, 0, 0, eyes, eyes, 0.9, 5);
      const horn = this._localToWorld(x, y + bounce, z, yaw, side * 0.24 * scale, 1.92 * scale, -0.32 * scale);
      this._draw("cone", horn.x, horn.y, horn.z, 0.16 * scale, 0.54 * scale, 0.16 * scale, yaw, -0.35, side * -0.45, bone, [0.1, 0.02, 0.01], 0.4);
      const fang = this._localToWorld(x, y + bounce, z, yaw, side * 0.11 * scale, 1.36 * scale, -0.82 * scale);
      this._draw("cone", fang.x, fang.y, fang.z, 0.07 * scale, 0.18 * scale, 0.07 * scale, yaw, Math.PI, 0, bone);
    }

    for (const side of [-1, 1]) {
      const reach = stride * side;
      const sh = this._localToWorld(x, y + bounce, z, yaw, side * 0.50 * scale, 1.38 * scale, -0.18 * scale);
      this._draw("sphere", sh.x, sh.y, sh.z, 0.32 * scale, 0.32 * scale, 0.32 * scale, yaw, 0, 0, muscle);
      const uArm = this._localToWorld(x, y + bounce, z, yaw, side * 0.55 * scale, 1.05 * scale, -0.45 * scale + reach * 0.22);
      this._draw("cylinder", uArm.x, uArm.y, uArm.z, 0.22 * scale, 0.65 * scale, 0.22 * scale, yaw, 0.85 + reach * 0.38, side * 0.15, hide);
      const claw = this._localToWorld(x, y + bounce, z, yaw, side * 0.52 * scale, 0.85 * scale, -0.78 * scale + reach * 0.30);
      this._draw("cone", claw.x, claw.y, claw.z, 0.18 * scale, 0.34 * scale, 0.18 * scale, yaw, -1.2, 0, bone);
    }

    for (const side of [-1, 1]) {
      const legAng = stride * 0.88 * side;
      const leg = this._localToWorld(x, y + bounce, z, yaw, side * 0.28 * scale, 0.48 * scale, 0.22 * scale + Math.sin(legAng) * 0.22);
      this._draw("cylinder", leg.x, leg.y, leg.z, 0.26 * scale, 0.78 * scale, 0.26 * scale, yaw, legAng, 0, hide);
      const foot = this._localToWorld(x, y + bounce, z, yaw, side * 0.28 * scale, 0.10 * scale, 0.14 * scale + Math.sin(legAng) * 0.28);
      this._draw("box", foot.x, foot.y, foot.z, 0.26 * scale, 0.16 * scale, 0.38 * scale, yaw, 0, 0, muscle);
    }

    for (let segIdx = 0; segIdx < 3; segIdx++) {
      const wag = Math.sin(timeSec * 12 + strideOffset - segIdx * 0.65) * (0.28 + segIdx * 0.12);
      const tPos = this._localToWorld(x, y + bounce, z, yaw, wag * (0.25 + segIdx * 0.2), (0.90 + segIdx * 0.10) * scale, (0.62 + segIdx * 0.34) * scale);
      const shape = segIdx === 2 ? "cone" : "cylinder";
      this._draw(shape, tPos.x, tPos.y, tPos.z, (0.12 - segIdx * 0.015) * scale, 0.38 * scale, (0.12 - segIdx * 0.015) * scale, yaw + wag, 1.15, 0, segIdx === 2 ? muscle : hide);
    }
  }
}

const _matBuf = new Float32Array(16);
const _projBuf = new Float32Array(16);
const _viewBuf = new Float32Array(16);

function _composeMatrix(x, y, z, sx, sy, sz, yaw, pitch, roll) {
  const cy = Math.cos(yaw), sy_ = Math.sin(yaw);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const cr = Math.cos(roll), sr = Math.sin(roll);

  _matBuf[0] = (cy * cr + sy_ * sp * sr) * sx;
  _matBuf[1] = (cp * sr) * sx;
  _matBuf[2] = (-sy_ * cr + cy * sp * sr) * sx;
  _matBuf[3] = 0;

  _matBuf[4] = (-cy * sr + sy_ * sp * cr) * sy;
  _matBuf[5] = (cp * cr) * sy;
  _matBuf[6] = (sy_ * sr + cy * sp * cr) * sy;
  _matBuf[7] = 0;

  _matBuf[8] = (sy_ * cp) * sz;
  _matBuf[9] = (-sp) * sz;
  _matBuf[10] = (cy * cp) * sz;
  _matBuf[11] = 0;

  _matBuf[12] = x;
  _matBuf[13] = y;
  _matBuf[14] = z;
  _matBuf[15] = 1;
  return _matBuf;
}

function _perspective(fov, aspect, near, far) {
  const f = 1.0 / Math.tan(fov / 2);
  const nf = 1 / (near - far);
  _projBuf[0] = f / aspect; _projBuf[1] = 0; _projBuf[2] = 0; _projBuf[3] = 0;
  _projBuf[4] = 0; _projBuf[5] = f; _projBuf[6] = 0; _projBuf[7] = 0;
  _projBuf[8] = 0; _projBuf[9] = 0; _projBuf[10] = (far + near) * nf; _projBuf[11] = -1;
  _projBuf[12] = 0; _projBuf[13] = 0; _projBuf[14] = 2 * far * near * nf; _projBuf[15] = 0;
  return _projBuf;
}

function _lookAt(eye, center, up) {
  let zx = eye[0] - center[0], zy = eye[1] - center[1], zz = eye[2] - center[2];
  let len = Math.hypot(zx, zy, zz) || 1;
  zx /= len; zy /= len; zz /= len;

  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  len = Math.hypot(xx, xy, xz) || 1;
  xx /= len; xy /= len; xz /= len;

  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;

  _viewBuf[0] = xx; _viewBuf[1] = yx; _viewBuf[2] = zx; _viewBuf[3] = 0;
  _viewBuf[4] = xy; _viewBuf[5] = yy; _viewBuf[6] = zy; _viewBuf[7] = 0;
  _viewBuf[8] = xz; _viewBuf[9] = yz; _viewBuf[10] = zz; _viewBuf[11] = 0;
  _viewBuf[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  _viewBuf[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  _viewBuf[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  _viewBuf[15] = 1;
  return _viewBuf;
}

window.TempleRenderer3D = TempleRenderer3D;
