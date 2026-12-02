/*
 * hero-3d.js — Cảnh Hero 3D phong cách Tactile Clay Studio (Hướng A: Sổ Điểm Danh Nổi 3D).
 * - Chạy bằng WebGL2 / WebGL1 thuần, 0 thư viện ngoài, 0 request mạng, tương thích CSP chặt.
 * - Hỗ trợ 2 cảnh đồng bộ phong cách:
 *     1) data-scene="attendance" (index.html): Sổ điểm danh sứ mờ nổi khối + kẹp đồng vàng + dấu tích ✓ 3D + thẻ chia sẻ bay quanh.
 *     2) data-scene="guide" (huong-dan-cai-dat.html): Khối tiện ích 3D + sổ điểm danh + huy hiệu bước 1·2·3 nổi khối.
 * - Phản hồi mượt theo chuột & cuộn trang; tự dừng vẽ khi ẩn tab, khi hero khuất khỏi khung nhìn, hoặc khi bật Giảm chuyển động (OS).
 * - Tự chuyển sang bản tĩnh SVG (#hero-fallback) nếu máy không hỗ trợ WebGL hoặc mất ngữ cảnh đồ hoạ.
 */
(function () {
  'use strict';

  const canvas = document.getElementById('hero-canvas');
  const shell = document.getElementById('hero-visual');
  const fallback = document.getElementById('hero-fallback');
  if (!canvas || !shell) return;

  const sceneType = canvas.getAttribute('data-scene') || 'attendance';

  // ==================== Toán ma trận 3D tối giản ====================
  const M4 = {
    mul(a, b) {
      const o = new Float32Array(16);
      for (let c = 0; c < 4; c++) {
        const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
        o[c * 4]     = a[0] * b0 + a[4] * b1 + a[8]  * b2 + a[12] * b3;
        o[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9]  * b2 + a[13] * b3;
        o[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
        o[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
      }
      return o;
    },
    persp(fovRad, aspect, near, far) {
      const f = 1 / Math.tan(fovRad / 2);
      const nf = 1 / (near - far);
      const m = new Float32Array(16);
      m[0] = f / aspect;
      m[5] = f;
      m[10] = (far + near) * nf;
      m[11] = -1;
      m[14] = 2 * far * near * nf;
      return m;
    },
    lookAt(eye, target, up) {
      let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
      const zl = Math.hypot(zx, zy, zz) || 1;
      zx /= zl; zy /= zl; zz /= zl;
      let xx = up[1] * zz - up[2] * zy;
      let xy = up[2] * zx - up[0] * zz;
      let xz = up[0] * zy - up[1] * zx;
      const xl = Math.hypot(xx, xy, xz) || 1;
      xx /= xl; xy /= xl; xz /= xl;
      const yx = zy * xz - zz * xy;
      const yy = zz * xx - zx * xz;
      const yz = zx * xy - zy * xx;
      const m = new Float32Array(16);
      m[0] = xx; m[1] = yx; m[2] = zx; m[3] = 0;
      m[4] = xy; m[5] = yy; m[6] = zy; m[7] = 0;
      m[8] = xz; m[9] = yz; m[10] = zz; m[11] = 0;
      m[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
      m[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
      m[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
      m[15] = 1;
      return m;
    },
    trs(t, r, s) {
      const tx = t[0], ty = t[1], tz = t[2];
      const rx = r[0], ry = r[1], rz = r[2];
      const sx = s[0], sy = s[1], sz = s[2];
      const cx = Math.cos(rx), sxr = Math.sin(rx);
      const cy = Math.cos(ry), syr = Math.sin(ry);
      const cz = Math.cos(rz), szr = Math.sin(rz);
      const m00 = cy * cz + syr * sxr * szr;
      const m01 = cx * szr;
      const m02 = -syr * cz + cy * sxr * szr;
      const m10 = -cy * szr + syr * sxr * cz;
      const m11 = cx * cz;
      const m12 = syr * szr + cy * sxr * cz;
      const m20 = syr * cx;
      const m21 = -sxr;
      const m22 = cy * cx;
      const m = new Float32Array(16);
      m[0] = m00 * sx; m[1] = m01 * sx; m[2]  = m02 * sx; m[3]  = 0;
      m[4] = m10 * sy; m[5] = m11 * sy; m[6]  = m12 * sy; m[7]  = 0;
      m[8] = m20 * sz; m[9] = m21 * sz; m[10] = m22 * sz; m[11] = 0;
      m[12] = tx;      m[13] = ty;      m[14] = tz;       m[15] = 1;
      return m;
    },
    normalMat3(m) {
      const a00 = m[0], a01 = m[1], a02 = m[2];
      const a10 = m[4], a11 = m[5], a12 = m[6];
      const a20 = m[8], a21 = m[9], a22 = m[10];
      const b01 = a22 * a11 - a12 * a21;
      const b11 = -a22 * a10 + a12 * a20;
      const b21 = a21 * a10 - a11 * a20;
      let det = a00 * b01 + a01 * b11 + a02 * b21;
      if (Math.abs(det) < 1e-8) return new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
      det = 1 / det;
      return new Float32Array([
        b01 * det,
        (-a22 * a01 + a02 * a21) * det,
        (a12 * a01 - a02 * a11) * det,
        b11 * det,
        (a22 * a00 - a02 * a20) * det,
        (-a12 * a00 + a02 * a10) * det,
        b21 * det,
        (-a21 * a00 + a01 * a20) * det,
        (a11 * a00 - a01 * a10) * det,
      ]);
    },
  };

  // ==================== Khởi tạo lưới hình học 3D vát cạnh mượt ====================
  function buildSphere(radius, latSegs, lonSegs) {
    const pos = [], norm = [], idx = [];
    for (let y = 0; y <= latSegs; y++) {
      const th = (y / latSegs) * Math.PI;
      const st = Math.sin(th), ct = Math.cos(th);
      for (let x = 0; x <= lonSegs; x++) {
        const ph = (x / lonSegs) * Math.PI * 2;
        const nx = st * Math.cos(ph), ny = ct, nz = st * Math.sin(ph);
        pos.push(nx * radius, ny * radius, nz * radius);
        norm.push(nx, ny, nz);
      }
    }
    const stride = lonSegs + 1;
    for (let y = 0; y < latSegs; y++) {
      for (let x = 0; x < lonSegs; x++) {
        const a = y * stride + x, b = a + stride;
        idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    return { pos: new Float32Array(pos), norm: new Float32Array(norm), idx: new Uint16Array(idx) };
  }

  function buildRoundedBox(w, h, d, radius, segs) {
    const r = Math.min(radius, w * 0.45, h * 0.45, d * 0.45);
    const hx = w / 2 - r, hy = h / 2 - r, hz = d / 2 - r;
    const n = segs || 4;
    const pos = [], norm = [], idx = [];
    const faces = [
      { dir: [1, 0, 0],  u: [0, 0, -1], v: [0, 1, 0] },
      { dir: [-1, 0, 0], u: [0, 0, 1],  v: [0, 1, 0] },
      { dir: [0, 1, 0],  u: [1, 0, 0],  v: [0, 0, -1] },
      { dir: [0, -1, 0], u: [1, 0, 0],  v: [0, 0, 1] },
      { dir: [0, 0, 1],  u: [1, 0, 0],  v: [0, 1, 0] },
      { dir: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] },
    ];
    let baseIdx = 0;
    for (const f of faces) {
      for (let iy = 0; iy <= n; iy++) {
        const tv = (iy / n) * 2 - 1;
        for (let ix = 0; ix <= n; ix++) {
          const tu = (ix / n) * 2 - 1;
          const cx = f.dir[0] + f.u[0] * tu + f.v[0] * tv;
          const cy = f.dir[1] + f.u[1] * tu + f.v[1] * tv;
          const cz = f.dir[2] + f.u[2] * tu + f.v[2] * tv;
          const sx = cx * (w / 2), sy = cy * (h / 2), sz = cz * (d / 2);
          const bx = Math.max(-hx, Math.min(hx, sx));
          const by = Math.max(-hy, Math.min(hy, sy));
          const bz = Math.max(-hz, Math.min(hz, sz));
          let nx = sx - bx, ny = sy - by, nz = sz - bz;
          const nl = Math.hypot(nx, ny, nz);
          if (nl > 1e-6) {
            nx /= nl; ny /= nl; nz /= nl;
          } else {
            nx = f.dir[0]; ny = f.dir[1]; nz = f.dir[2];
          }
          pos.push(bx + nx * r, by + ny * r, bz + nz * r);
          norm.push(nx, ny, nz);
        }
      }
      const stride = n + 1;
      for (let iy = 0; iy < n; iy++) {
        for (let ix = 0; ix < n; ix++) {
          const a = baseIdx + iy * stride + ix;
          const b = a + stride;
          idx.push(a, a + 1, b, b, a + 1, b + 1);
        }
      }
      baseIdx += stride * stride;
    }
    return { pos: new Float32Array(pos), norm: new Float32Array(norm), idx: new Uint16Array(idx) };
  }

  function buildTorus(R, r, segU, segV) {
    const pos = [], norm = [], idx = [];
    for (let j = 0; j <= segV; j++) {
      const v = (j / segV) * Math.PI * 2;
      const cv = Math.cos(v), sv = Math.sin(v);
      for (let i = 0; i <= segU; i++) {
        const u = (i / segU) * Math.PI * 2;
        const cu = Math.cos(u), su = Math.sin(u);
        const rr = R + r * cv;
        pos.push(rr * cu, rr * su, r * sv);
        norm.push(cv * cu, cv * su, sv);
      }
    }
    const stride = segU + 1;
    for (let j = 0; j < segV; j++) {
      for (let i = 0; i < segU; i++) {
        const a = j * stride + i, b = a + stride;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    return { pos: new Float32Array(pos), norm: new Float32Array(norm), idx: new Uint16Array(idx) };
  }

  function buildCylinder(rTop, rBot, h, segs) {
    const pos = [], norm = [], idx = [];
    const hh = h / 2;
    const slope = (rBot - rTop) / h;
    for (let y = 0; y <= 1; y++) {
      const py = y ? hh : -hh;
      const rad = y ? rTop : rBot;
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        const nl = Math.hypot(ca, slope, sa) || 1;
        pos.push(ca * rad, py, sa * rad);
        norm.push(ca / nl, slope / nl, sa / nl);
      }
    }
    const stride = segs + 1;
    for (let i = 0; i < segs; i++) {
      const a = i, b = stride + i;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
    const addCap = (py, rad, ny, flip) => {
      const cIdx = pos.length / 3;
      pos.push(0, py, 0); norm.push(0, ny, 0);
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        pos.push(Math.cos(a) * rad, py, Math.sin(a) * rad);
        norm.push(0, ny, 0);
      }
      for (let i = 0; i < segs; i++) {
        const i1 = cIdx + 1 + i, i2 = i1 + 1;
        if (flip) idx.push(cIdx, i2, i1); else idx.push(cIdx, i1, i2);
      }
    };
    addCap(hh, rTop, 1, true);
    addCap(-hh, rBot, -1, false);
    return { pos: new Float32Array(pos), norm: new Float32Array(norm), idx: new Uint16Array(idx) };
  }

  function buildShadowDisc(rx, rz, segs) {
    const pos = [0, 0, 0], norm = [0, 1, 0], idx = [];
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      pos.push(Math.cos(a) * rx, 0, Math.sin(a) * rz);
      norm.push(0, 0, 0);
    }
    for (let i = 0; i < segs; i++) idx.push(0, i + 2, i + 1);
    return { pos: new Float32Array(pos), norm: new Float32Array(norm), idx: new Uint16Array(idx) };
  }

  // ==================== Shader ánh sáng Studio ACES Filmic ====================
  const VS_SRC = `
    attribute vec3 aPos;
    attribute vec3 aNorm;
    uniform mat4 uProj;
    uniform mat4 uView;
    uniform mat4 uModel;
    uniform mat3 uNormalMat;
    varying vec3 vWorldPos;
    varying vec3 vNormal;
    varying float vRadial;
    void main() {
      vec4 wp = uModel * vec4(aPos, 1.0);
      vWorldPos = wp.xyz;
      vNormal = normalize(uNormalMat * aNorm);
      vRadial = aNorm.y;
      gl_Position = uProj * uView * wp;
    }
  `;

  const FS_SRC = `
    precision mediump float;
    varying vec3 vWorldPos;
    varying vec3 vNormal;
    varying float vRadial;

    uniform vec3 uCamPos;
    uniform vec3 uColor;
    uniform vec3 uEmissive;
    uniform vec3 uKeyDir;
    uniform vec3 uKeyColor;
    uniform vec3 uRimDir;
    uniform vec3 uRimColor;
    uniform vec3 uSkyColor;
    uniform vec3 uGroundColor;
    uniform float uRoughness;
    uniform float uMetal;
    uniform float uFresnel;
    uniform float uAlpha;
    uniform int uIsShadow;

    vec3 aces(vec3 x) {
      return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    }

    void main() {
      if (uIsShadow == 1) {
        float soft = smoothstep(0.0, 1.0, vRadial);
        gl_FragColor = vec4(uColor, soft * soft * uAlpha);
        return;
      }
      vec3 N = normalize(vNormal);
      vec3 V = normalize(uCamPos - vWorldPos);
      vec3 L1 = normalize(uKeyDir);
      vec3 L2 = normalize(uRimDir);

      vec3 baseLin = pow(max(uColor, vec3(0.0)), vec3(2.2));
      float hemi = N.y * 0.5 + 0.5;
      vec3 ambient = mix(uGroundColor, uSkyColor, hemi) * baseLin * 0.48;

      float wrap = 0.14;
      float ndl1 = max((dot(N, L1) + wrap) / (1.0 + wrap), 0.0);
      vec3 diffuse1 = baseLin * uKeyColor * ndl1 * (1.0 - uMetal * 0.52) * 1.15;

      float ndl2 = max(dot(N, L2), 0.0);
      vec3 diffuse2 = baseLin * uRimColor * ndl2 * 0.36;

      float shininess = mix(110.0, 14.0, clamp(uRoughness, 0.04, 1.0));
      vec3 H1 = normalize(L1 + V);
      float spec1 = pow(max(dot(N, H1), 0.0), shininess) * mix(1.15, 0.18, uRoughness);
      vec3 specCol = mix(vec3(1.0), baseLin * 1.3 + vec3(0.18), uMetal);
      vec3 specular = specCol * uKeyColor * spec1;

      float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0) * uFresnel;
      vec3 rim = uRimColor * fres * 0.72;

      vec3 col = ambient + diffuse1 + diffuse2 + specular + rim + uEmissive;
      col = aces(col * 1.08);
      col = pow(col, vec3(1.0 / 2.2));
      gl_FragColor = vec4(col, uAlpha);
    }
  `;

  function compileShader(gl, type, src) {
    const s = gl.createShader(type);
    if (!s) return null;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      gl.deleteShader(s);
      return null;
    }
    return s;
  }

  function createEngine() {
    if (window.__DIEM_DANH_FORCE_NO_WEBGL__) return null;
    let gl = null;
    try {
      const strictOpts = { alpha: true, antialias: true, powerPreference: 'default', failIfMajorPerformanceCaveat: true };
      const softOpts = { alpha: true, antialias: true, powerPreference: 'default' };
      gl = canvas.getContext('webgl2', strictOpts) ||
           canvas.getContext('webgl', strictOpts) ||
           canvas.getContext('webgl2', softOpts) ||
           canvas.getContext('webgl', softOpts);
    } catch (e) {
      gl = null;
    }
    if (!gl) return null;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VS_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FS_SRC);
    if (!vs || !fs) return null;

    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;

    const loc = {
      aPos: gl.getAttribLocation(prog, 'aPos'),
      aNorm: gl.getAttribLocation(prog, 'aNorm'),
      uProj: gl.getUniformLocation(prog, 'uProj'),
      uView: gl.getUniformLocation(prog, 'uView'),
      uModel: gl.getUniformLocation(prog, 'uModel'),
      uNormalMat: gl.getUniformLocation(prog, 'uNormalMat'),
      uCamPos: gl.getUniformLocation(prog, 'uCamPos'),
      uColor: gl.getUniformLocation(prog, 'uColor'),
      uEmissive: gl.getUniformLocation(prog, 'uEmissive'),
      uKeyDir: gl.getUniformLocation(prog, 'uKeyDir'),
      uKeyColor: gl.getUniformLocation(prog, 'uKeyColor'),
      uRimDir: gl.getUniformLocation(prog, 'uRimDir'),
      uRimColor: gl.getUniformLocation(prog, 'uRimColor'),
      uSkyColor: gl.getUniformLocation(prog, 'uSkyColor'),
      uGroundColor: gl.getUniformLocation(prog, 'uGroundColor'),
      uRoughness: gl.getUniformLocation(prog, 'uRoughness'),
      uMetal: gl.getUniformLocation(prog, 'uMetal'),
      uFresnel: gl.getUniformLocation(prog, 'uFresnel'),
      uAlpha: gl.getUniformLocation(prog, 'uAlpha'),
      uIsShadow: gl.getUniformLocation(prog, 'uIsShadow'),
    };

    function upload(geo) {
      const pb = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, pb);
      gl.bufferData(gl.ARRAY_BUFFER, geo.pos, gl.STATIC_DRAW);
      const nb = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, nb);
      gl.bufferData(gl.ARRAY_BUFFER, geo.norm, gl.STATIC_DRAW);
      const ib = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geo.idx, gl.STATIC_DRAW);
      return { pb, nb, ib, count: geo.idx.length };
    }

    const meshes = {
      board: upload(buildRoundedBox(2.08, 2.54, 0.18, 0.08, 4)),
      boardBack: upload(buildRoundedBox(2.18, 2.64, 0.16, 0.09, 4)),
      clipBase: upload(buildRoundedBox(0.86, 0.34, 0.24, 0.08, 4)),
      clipRing: upload(buildTorus(0.16, 0.048, 24, 12)),
      rowBar: upload(buildRoundedBox(1.12, 0.14, 0.08, 0.035, 3)),
      rowBarShort: upload(buildRoundedBox(0.76, 0.14, 0.08, 0.035, 3)),
      badgeDisc: upload(buildCylinder(0.19, 0.19, 0.09, 24)),
      checkShort: upload(buildRoundedBox(0.165, 0.06, 0.06, 0.02, 2)),
      checkLong: upload(buildRoundedBox(0.285, 0.06, 0.06, 0.02, 2)),
      miniCard: upload(buildRoundedBox(0.9, 0.58, 0.1, 0.045, 3)),
      miniCardLine: upload(buildRoundedBox(0.56, 0.085, 0.04, 0.015, 2)),
      haloRing: upload(buildTorus(1.88, 0.042, 48, 12)),
      orbSmall: upload(buildSphere(0.085, 10, 14)),
      shadow: upload(buildShadowDisc(1.5, 1.1, 32)),
      extCube: upload(buildRoundedBox(1.38, 1.38, 0.36, 0.14, 4)),
    };

    let boundMesh = null;
    function bindMesh(m) {
      if (boundMesh === m) return;
      boundMesh = m;
      gl.bindBuffer(gl.ARRAY_BUFFER, m.pb);
      gl.enableVertexAttribArray(loc.aPos);
      gl.vertexAttribPointer(loc.aPos, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.nb);
      gl.enableVertexAttribArray(loc.aNorm);
      gl.vertexAttribPointer(loc.aNorm, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ib);
    }

    function drawItem(mesh, modelMat, mat) {
      bindMesh(mesh);
      gl.uniformMatrix4fv(loc.uModel, false, modelMat);
      gl.uniformMatrix3fv(loc.uNormalMat, false, M4.normalMat3(modelMat));
      gl.uniform3fv(loc.uColor, mat.color);
      gl.uniform3fv(loc.uEmissive, mat.emissive || [0, 0, 0]);
      gl.uniform1f(loc.uRoughness, mat.roughness != null ? mat.roughness : 0.42);
      gl.uniform1f(loc.uMetal, mat.metal || 0);
      gl.uniform1f(loc.uFresnel, mat.fresnel != null ? mat.fresnel : 0.25);
      gl.uniform1f(loc.uAlpha, mat.alpha != null ? mat.alpha : 1.0);
      gl.uniform1i(loc.uIsShadow, mat.isShadow ? 1 : 0);
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
    }

    function drawCheckmark(parentMat, x, y, z, scale, color, emissive) {
      const base = M4.mul(parentMat, M4.trs([x, y, z], [0, 0, 0], [scale, scale, scale]));
      const m1 = M4.mul(base, M4.trs([-0.068, -0.028, 0], [0, 0, -0.78], [1, 1, 1]));
      const m2 = M4.mul(base, M4.trs([0.058, 0.018, 0], [0, 0, 0.78], [1, 1, 1]));
      const mat = { color, emissive: emissive || [0.35, 0.35, 0.35], roughness: 0.2, metal: 0.05, fresnel: 0.2 };
      drawItem(meshes.checkShort, m1, mat);
      drawItem(meshes.checkLong, m2, mat);
    }

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      const cw = Math.max(1, canvas.clientWidth || shell.clientWidth || 420);
      const ch = Math.max(1, canvas.clientHeight || shell.clientHeight || 280);
      const w = Math.max(1, Math.floor(cw * dpr));
      const h = Math.max(1, Math.floor(ch * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
      return w / h;
    }

    function beginStudio(eye, target, aspect, mx) {
      gl.useProgram(prog);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      boundMesh = null;

      const proj = M4.persp(0.64, aspect, 0.1, 40);
      const view = M4.lookAt(eye, target, [0, 1, 0]);
      gl.uniformMatrix4fv(loc.uProj, false, proj);
      gl.uniformMatrix4fv(loc.uView, false, view);
      gl.uniform3fv(loc.uCamPos, eye);
      gl.uniform3fv(loc.uKeyDir, [0.6 + mx * 0.4, 0.9, 0.85]);
      gl.uniform3fv(loc.uKeyColor, [1.05, 1.02, 0.98]);
      gl.uniform3fv(loc.uRimDir, [-0.85, 0.4, -0.55]);
      gl.uniform3fv(loc.uRimColor, [0.62, 0.44, 1.0]);
      gl.uniform3fv(loc.uSkyColor, [0.98, 0.96, 1.0]);
      gl.uniform3fv(loc.uGroundColor, [0.48, 0.38, 0.72]);
    }

    // Cảnh chính: Sổ Điểm Danh Nổi 3D (trang index.html)
    function renderAttendance(t, mx, my, scrollP, checkBoost) {
      const aspect = resize();
      const eye = [mx * 0.72, 0.3 - my * 0.42 + scrollP * 0.72, 5.75];
      beginStudio(eye, [0, 0.02, 0], aspect, mx);

      const speed = 1 + checkBoost * 1.35;
      const floatY = Math.sin(t * 1.4 * speed) * 0.07;
      const rotY = -0.27 + mx * 0.32 + Math.sin(t * 0.7) * 0.05 + scrollP * 0.25;
      const rotX = 0.08 + my * 0.22 + scrollP * 0.18;

      gl.depthMask(false);
      drawItem(meshes.shadow, M4.trs([0.05, -1.58, -0.05], [0, 0, 0], [1.24 - floatY * 0.3, 1, 0.88]), {
        color: [0.22, 0.1, 0.45], alpha: 0.27, isShadow: true,
      });
      gl.depthMask(true);

      const haloM = M4.trs([0.08, 0.04, -1.0], [0.46 + my * 0.12, -0.22 + t * 0.22 * speed, 0.24], [1.02, 1.02, 1.02]);
      drawItem(meshes.haloRing, haloM, { color: [0.55, 0.38, 0.92], roughness: 0.24, metal: 0.25, fresnel: 0.55, alpha: 0.58 });

      const boardM = M4.trs([0, floatY, 0], [rotX, rotY, -0.04], [1, 1, 1]);
      drawItem(meshes.boardBack, M4.mul(boardM, M4.trs([0, 0, -0.07], [0, 0, 0], [1, 1, 1])), {
        color: [0.34, 0.19, 0.65], roughness: 0.42, metal: 0.1, fresnel: 0.45,
      });
      drawItem(meshes.board, boardM, {
        color: [0.99, 0.985, 1.0], roughness: 0.36, fresnel: 0.22,
      });

      const clipM = M4.mul(boardM, M4.trs([0, 1.24, 0.14], [0, 0, 0], [1, 1, 1]));
      drawItem(meshes.clipBase, clipM, { color: [0.95, 0.72, 0.16], roughness: 0.18, metal: 0.65, fresnel: 0.45 });
      drawItem(meshes.clipRing, M4.mul(clipM, M4.trs([0, 0.18, 0.02], [0, 0, 0], [1, 1, 1])), {
        color: [0.98, 0.8, 0.26], roughness: 0.16, metal: 0.75, fresnel: 0.5,
      });

      const rowData = [
        { y: 0.64, short: false, col: [0.06, 0.58, 0.52], em: [0.01, 0.08, 0.07] },
        { y: 0.18, short: true,  col: [0.35, 0.18, 0.72], em: [0.05, 0.02, 0.12] },
        { y: -0.28, short: false, col: [0.06, 0.58, 0.52], em: [0.01, 0.08, 0.07] },
        { y: -0.74, short: true, col: [0.92, 0.62, 0.1],  em: [0.08, 0.04, 0.0] },
      ];
      rowData.forEach((row, i) => {
        const pulse = Math.max(0, Math.sin(t * 2.2 * speed - i * 1.15));
        const popZ = 0.13 + pulse * 0.055;
        const barM = M4.mul(boardM, M4.trs([-0.24, row.y, 0.11], [0, 0, 0], [1, 1, 1]));
        drawItem(row.short ? meshes.rowBarShort : meshes.rowBar, barM, {
          color: i === 3 ? [0.82, 0.77, 0.92] : [0.7, 0.63, 0.86], roughness: 0.46, fresnel: 0.18,
        });
        const discM = M4.mul(boardM, M4.trs([0.62, row.y, popZ], [Math.PI / 2, 0, 0], [1 + pulse * 0.08, 1, 1 + pulse * 0.08]));
        drawItem(meshes.badgeDisc, discM, { color: row.col, emissive: row.em, roughness: 0.25, metal: 0.1, fresnel: 0.35 });
        if (i < 3) {
          drawCheckmark(boardM, 0.62, row.y, popZ + 0.06, 0.85, [1, 1, 1], [0.5, 0.5, 0.5]);
        }
      });

      const cards = [
        { pos: [-1.72, 0.42 + Math.sin(t * 1.7) * 0.11, 0.45], rot: [0.15, 0.38 + mx * 0.2, -0.13], col: [0.99, 0.985, 1], bar: [0.35, 0.18, 0.72] },
        { pos: [1.72, -0.26 + Math.cos(t * 1.5) * 0.11, 0.52], rot: [-0.1, -0.38 + mx * 0.2, 0.11], col: [0.97, 1, 0.99], bar: [0.06, 0.58, 0.52] },
        { pos: [1.44, 0.95 + Math.sin(t * 1.9 + 1) * 0.08, -0.32], rot: [0.18, -0.26, -0.09], col: [1, 0.99, 0.95], bar: [0.92, 0.62, 0.1] },
      ];
      cards.forEach((c) => {
        const cm = M4.trs(c.pos, c.rot, [1, 1, 1]);
        drawItem(meshes.miniCard, cm, { color: c.col, roughness: 0.32, fresnel: 0.3 });
        drawItem(meshes.miniCardLine, M4.mul(cm, M4.trs([-0.06, 0.08, 0.062], [0, 0, 0], [1, 1, 1])), { color: c.bar, roughness: 0.3 });
        drawItem(meshes.miniCardLine, M4.mul(cm, M4.trs([-0.14, -0.09, 0.062], [0, 0, 0], [0.68, 0.85, 1])), { color: [0.74, 0.69, 0.86], roughness: 0.45 });
      });

      for (let i = 0; i < 4; i++) {
        const p = (t * 0.55 * speed + i * 0.25) % 1;
        const side = i % 2 === 0 ? -1 : 1;
        const bx = side * (1.58 * (1 - p) + 0.56 * p);
        const by = (i < 2 ? 0.36 : -0.36) + Math.sin(p * Math.PI) * 0.34;
        const bz = 0.45 * (1 - p) + 0.22 * p;
        const sc = Math.sin(p * Math.PI) * 1.15;
        if (sc > 0.05) {
          drawItem(meshes.orbSmall, M4.trs([bx, by, bz], [0, 0, 0], [sc, sc, sc]), {
            color: side < 0 ? [0.42, 0.22, 0.84] : [0.06, 0.62, 0.55],
            emissive: side < 0 ? [0.14, 0.05, 0.32] : [0.01, 0.18, 0.15],
            roughness: 0.14,
          });
        }
      }
    }

    // Cảnh phụ đồng bộ: Khối Tiện Ích & Sổ Điểm Danh 3D (huong-dan-cai-dat.html)
    function renderGuide(t, mx, my, scrollP) {
      const aspect = resize();
      const eye = [mx * 0.65, 0.28 - my * 0.38 + scrollP * 0.6, 5.2];
      beginStudio(eye, [0, 0, 0], aspect, mx);

      const floatY = Math.sin(t * 1.35) * 0.07;

      gl.depthMask(false);
      drawItem(meshes.shadow, M4.trs([0, -1.35, 0], [0, 0, 0], [1.22 - floatY * 0.25, 1, 0.85]), {
        color: [0.22, 0.1, 0.45], alpha: 0.25, isShadow: true,
      });
      gl.depthMask(true);

      const haloM = M4.trs([0, 0.05, -0.8], [0.5 + my * 0.1, t * 0.25, 0.2], [0.88, 0.88, 0.88]);
      drawItem(meshes.haloRing, haloM, { color: [0.55, 0.38, 0.92], roughness: 0.24, metal: 0.25, fresnel: 0.55, alpha: 0.55 });

      // Khối biểu tượng tiện ích Điểm danh share 3D ở trung tâm
      const cubeM = M4.trs([-0.18, floatY + 0.06, 0.15], [0.12 + my * 0.2, -0.32 + mx * 0.3 + Math.sin(t * 0.8) * 0.06, -0.05], [1, 1, 1]);
      drawItem(meshes.extCube, cubeM, {
        color: [0.34, 0.19, 0.68], roughness: 0.28, metal: 0.16, fresnel: 0.55,
      });
      // Huy hiệu tròn trắng sứ + dấu tích vàng đồng nổi trên khối tiện ích
      drawItem(meshes.badgeDisc, M4.mul(cubeM, M4.trs([0, 0, 0.19], [Math.PI / 2, 0, 0], [2.15, 1.1, 2.15])), {
        color: [0.99, 0.98, 1.0], roughness: 0.3, fresnel: 0.25,
      });
      drawCheckmark(cubeM, 0, 0, 0.26, 1.75, [0.95, 0.7, 0.12], [0.18, 0.1, 0.0]);

      // 3 thẻ bước cài đặt (Bước 1 · 2 · 3) bay quanh khối tiện ích
      const steps = [
        { pos: [1.38, 0.56 + Math.sin(t * 1.6) * 0.09, 0.36], rot: [0.1, -0.35 + mx * 0.18, 0.08], col: [0.06, 0.58, 0.52] },
        { pos: [1.44, -0.38 + Math.cos(t * 1.5) * 0.09, 0.44], rot: [-0.08, -0.32 + mx * 0.18, -0.06], col: [0.35, 0.18, 0.72] },
        { pos: [-1.52, -0.22 + Math.sin(t * 1.8 + 1) * 0.09, 0.32], rot: [0.12, 0.36 + mx * 0.18, -0.1], col: [0.92, 0.62, 0.1] },
      ];
      steps.forEach((s) => {
        const sm = M4.trs(s.pos, s.rot, [0.92, 0.92, 0.92]);
        drawItem(meshes.miniCard, sm, { color: [0.99, 0.985, 1], roughness: 0.32, fresnel: 0.3 });
        drawItem(meshes.miniCardLine, M4.mul(sm, M4.trs([-0.05, 0.08, 0.06], [0, 0, 0], [1, 1, 1])), { color: s.col, roughness: 0.28 });
        drawItem(meshes.miniCardLine, M4.mul(sm, M4.trs([-0.14, -0.09, 0.06], [0, 0, 0], [0.68, 0.85, 1])), { color: [0.74, 0.69, 0.86], roughness: 0.45 });
      });
    }

    return {
      gl,
      render(t, mx, my, scrollP, checkBoost) {
        if (sceneType === 'guide') renderGuide(t, mx, my, scrollP);
        else renderAttendance(t, mx, my, scrollP, checkBoost);
      },
    };
  }

  // ==================== Vòng đời, Giảm chuyển động, Tạm dừng thông minh ====================
  const mqReduced = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let reducedMotion = mqReduced ? mqReduced.matches : false;
  let heroVisible = true;
  let contextLost = false;
  let targetMx = 0, targetMy = 0, curMx = 0, curMy = 0;
  let scrollP = 0;
  let checkBoost = 0, targetBoost = 0;

  let engine = createEngine();

  function applyFallbackState() {
    const useStatic = !engine || contextLost;
    canvas.hidden = useStatic;
    if (fallback) fallback.hidden = !useStatic;
    shell.setAttribute('data-render-mode', useStatic ? 'fallback' : (reducedMotion ? 'static-3d' : 'live-3d'));
  }

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    contextLost = true;
    applyFallbackState();
    syncLoop();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    engine = createEngine();
    applyFallbackState();
    syncLoop();
  });

  if (mqReduced) {
    const onMotionChange = (e) => {
      reducedMotion = !!e.matches;
      applyFallbackState();
      syncLoop();
    };
    if (mqReduced.addEventListener) mqReduced.addEventListener('change', onMotionChange);
    else if (mqReduced.addListener) mqReduced.addListener(onMotionChange);
  }

  window.addEventListener('pointermove', (e) => {
    if (reducedMotion || !heroVisible) return;
    const rect = shell.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    targetMx = Math.max(-1, Math.min(1, (e.clientX - cx) / Math.max(280, rect.width)));
    targetMy = Math.max(-1, Math.min(1, (e.clientY - cy) / Math.max(200, rect.height)));
  }, { passive: true });

  window.addEventListener('scroll', () => {
    if (reducedMotion) return;
    scrollP = Math.max(0, Math.min(1, window.scrollY / 360));
  }, { passive: true });

  if ('IntersectionObserver' in window) {
    new IntersectionObserver((entries) => {
      heroVisible = entries[0] ? entries[0].isIntersecting : true;
      syncLoop();
    }, { threshold: 0.01 }).observe(shell);
  }
  document.addEventListener('visibilitychange', syncLoop);
  window.addEventListener('resize', () => {
    if (engine && !contextLost && !rafId) {
      engine.render(1.25, 0, 0, 0, 0);
    }
  }, { passive: true });

  let rafId = 0;
  let lastTs = 0;
  let simTime = 1.25;
  let frameCount = 0;
  let fpsWindowFrames = 0;
  let fpsWindowStart = 0;
  let lastFps = 0;

  function shouldAnimate() {
    return !!engine && !contextLost && !reducedMotion && heroVisible && !document.hidden;
  }

  function tick(ts) {
    rafId = 0;
    if (!shouldAnimate()) return;
    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts;
    simTime += dt;
    curMx += (targetMx - curMx) * Math.min(1, dt * 6.5);
    curMy += (targetMy - curMy) * Math.min(1, dt * 6.5);
    checkBoost += (targetBoost - checkBoost) * Math.min(1, dt * 4.0);

    engine.render(simTime, curMx, curMy, scrollP, checkBoost);
    frameCount++;
    fpsWindowFrames++;
    if (!fpsWindowStart) fpsWindowStart = ts;
    if (ts - fpsWindowStart >= 500) {
      lastFps = Math.round((fpsWindowFrames * 1000) / (ts - fpsWindowStart));
      fpsWindowFrames = 0;
      fpsWindowStart = ts;
    }
    rafId = requestAnimationFrame(tick);
  }

  function syncLoop() {
    if (shouldAnimate()) {
      if (!rafId) {
        lastTs = 0;
        fpsWindowFrames = 0;
        fpsWindowStart = 0;
        rafId = requestAnimationFrame(tick);
      }
    } else {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (engine && !contextLost) {
        // Vẽ 1 khung tĩnh ở góc chuẩn khi bật Giảm chuyển động hoặc khi mới dừng
        curMx = 0; curMy = 0;
        engine.render(1.25, 0, 0, 0, 0);
      }
    }
  }

  // Cho phép app.js báo trạng thái đang Check (tăng nhịp hạt xác thực nhẹ nhàng) và để DevTools/E2E đọc thông số
  window.__DIEM_DANH_HERO_3D__ = {
    scene: sceneType,
    isWebGL: () => !!engine && !contextLost,
    isAnimating: () => !!rafId,
    isReducedMotion: () => reducedMotion,
    getFrameCount: () => frameCount,
    getLastFps: () => lastFps,
    setBusy(busy) { targetBoost = busy ? 1 : 0; },
  };

  applyFallbackState();
  syncLoop();
})();
