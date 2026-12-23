/* =========================================================
   Orvya Stays: the Rishikesh 1 BHK in 3D
   Draws the apartment model in assets/model/ with WebGL 2, moves the
   camera as the page scrolls, and runs the full-screen "walk" mode.
   You do not need to edit this file to change text or links.
   ========================================================= */
(function () {
  "use strict";

  var home = document.querySelector("[data-home3d]");
  if (!home) return;

  var stage = home.querySelector("[data-stage]");
  var canvas = home.querySelector("canvas");
  var frameDoll = home.querySelector('[data-frame="doll"]');
  var framePlan = home.querySelector('[data-frame="plan"]');
  var tagsEl = home.querySelector("[data-tags]");
  var chapters = Array.prototype.slice.call(home.querySelectorAll("[data-chapter]"));
  var walker = home.querySelector("[data-walker]");
  var openers = document.querySelectorAll("[data-walk-open]");
  var statusEl = home.querySelector("[data-walk-status]");
  var calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var DIR = "assets/model/";
  var DEG = Math.PI / 180;

  /* ---------- Places in the apartment (metres) ---------- */
  // name, x, y, yaw, pitch
  var VIEWS = [
    ["Living room", 2.75, 0.75, -32, -14],
    ["Projector wall", 1.25, 3.0, 152, -8],
    ["Kitchen", 2.75, 1.95, 117, -13],
    ["Bedroom", 3.5, 2.8, 38, -15],
    ["TV wall", 3.62, 5.7, 150, -10],
    ["Bathroom", 2.85, 4.75, -74, -14]
  ];
  // Floor areas a visitor can stand on: x0, x1, y0, y1
  var AREA = [[0.05, 2.95, 0.3, 1.8], [1.02, 1.3, 1.6, 3.1], [1.02, 2.75, 2.75, 3.12], [2.6, 2.75, 1.3, 3.12], [2.85, 4.25, 0.8, 2.2], [3.4, 3.9, 2.1, 2.8], [3.4, 3.85, 2.7, 5.85], [3.4, 6.6, 2.75, 3.75], [6.05, 6.5, 2.75, 5.4], [2.2, 3.6, 4.6, 4.9], [1.25, 2.35, 4.55, 6.0]];
  // name, size, label position, footprint
  var ROOMS = [
    ["Living room", "3.1 × 4.1 m", [1.55, 2.2, 0.2], [0, 3.1, 0, 4.2]],
    ["Kitchen", "2.0 × 2.4 m", [4.0, 1.35, 0.2], [3.1, 5.2, 0, 2.42]],
    ["Bedroom", "3.6 × 3.5 m", [5.0, 4.4, 0.6], [3.15, 6.9, 2.42, 6.2]],
    ["Bathroom", "1.8 × 1.9 m", [1.6, 5.4, 0.6], [0, 3.15, 4.2, 6.5]]
  ];
  var CENTRE = [2.95, 3.15, 0.9];
  var DOLL = { az: -0.62, el: 0.86, dist: 18, tan: 0.29 };
  var PLAN = { dist: 18, tan: 0.262 };
  // The scroll walk: x, y, yaw, pitch. Stops are named; the rest only guide
  // the camera around the corner and through the bedroom door.
  var PATH = [[2.8, 0.62, -34, -13], [1.2, 3.05, 150, -9], [2.7, 2.0, 112, -13], [3.5, 1.35, 40, -10], [3.62, 2.35, 12, -10], [3.5, 2.85, 40, -15]];
  // Tall phone screens see less to each side, so two stops look elsewhere: index, yaw
  var PORTRAIT_YAW = { 1: 166, 5: 27 };
  var STOPS = { living: 0, film: 1, kitchen: 2, bedroom: 5 };

  /* ---------- Shaders ---------- */
  var VS = "#version 300 es\n" +
    "layout(location=0)in vec3 p;layout(location=1)in vec3 n;layout(location=2)in vec2 uv;layout(location=3)in vec2 lu;layout(location=4)in vec4 lt;" +
    "uniform mat4 M;uniform vec3 lo,ex;out vec3 P,N;out vec2 U,L;out vec3 C;flat out int K;" +
    "void main(){P=lo+p*ex;N=n;U=uv;L=lu;C=lt.rgb;K=int(lt.a*255.+.5);gl_Position=M*vec4(P,1);}";
  var FS = "#version 300 es\n" +
    "precision highp float;precision highp sampler2DArray;precision highp sampler3D;" +
    "in vec3 P,N;in vec2 U,L;in vec3 C;flat in int K;out vec4 o;" +
    "uniform vec3 eye,col,ecol,b0,b1,pr;uniform float rough,metal,spec,es,cut,night;uniform int tx,lampy;" +
    "uniform sampler2D T;uniform sampler2DArray LM;uniform samplerCube E;uniform sampler3D G;" +
    "vec3 env(vec3 r,float l){vec3 a=(b0-P)/r,b=(b1-P)/r,m=max(a,b);float d=max(min(min(m.x,m.y),m.z),0.);vec3 e=textureLod(E,P+r*d-pr,l).rgb;return e*e*4.*mix(1.,.16,night);}" +
    // Film night: the floor lamp and the projector screen are the only lights left on
    "vec3 dusk(vec3 n){if(P.x>3.12||P.y>4.2)return vec3(.05,.05,.07);" +
    "vec3 a=vec3(.5,3.72,1.35)-P;float da=dot(a,a);vec3 s=vec3(clamp(P.x,.95,2.8),.02,clamp(P.z,.64,1.98))-P;float ds=dot(s,s);" +
    "return vec3(.035,.035,.055)+vec3(1.,.56,.22)*(.35+.65*max(dot(n,normalize(a)),0.))*1.15/(.35+da)" +
    "+vec3(.12,.3,1.)*(.12+.88*max(dot(n,normalize(s+vec3(0,.001,0))),0.))*max(-normalize(s+vec3(0,-.02,0)).y,.15)*1.5/(.6+ds);}" +
    "void main(){if(P.z>cut)discard;vec3 V=normalize(P-eye),n=normalize(N);if(dot(n,V)>0.)n=-n;vec3 r=reflect(V,n),q;" +
    "if(metal>.5)q=env(r,rough*9.)*col;" +
    "else{vec3 a=tx>0?pow(texture(T,U).rgb,vec3(2.2)):col,l;" +
    "if(K<4){l=texture(LM,vec3(L,float(K))).rgb;l=l*l*4.;l=mix(l,dusk(n),night);}" +
    "else if(K==8){l=vec3(.05,.034,.026)*(1.+.9*max(n.z,0.)+.5*n.x-.35*n.y);}" +
    "else{l=C*C*4.;l=mix(l,dusk(n),night);}" +
    "q=a*l;" +
    "if(es>0.)q+=(tx>0?a:ecol)*es*(lampy>0?mix(1.,.62,night):mix(1.,.04,night));" +
    "else if(rough<.5&&K!=8){float c=max(-dot(n,V),.02),f=(.04+.96*pow(1.-c,5.))*min(1.,spec*1.9)*(1.-rough*.8);q=mix(q,env(r,rough*8.),f);}}" +
    "vec3 t=clamp((log2(max(q*1.2,vec3(1e-4)))+10.)/16.,0.,1.);vec3 g=texture(G,(t*47.+.5)/48.).rgb;" +
    // The bright edge while the walls grow
    "float e=cut-P.z;g+=vec3(.36,.58,1.)*(exp(-e*26.)*1.1+exp(-e*5.)*.22)*step(cut,2.98);" +
    "o=vec4(g,1);}";

  /* ---------- State ---------- */
  var gl, S, prog, loc = {}, vao, tex = {}, envs = [], lmT, lutT;
  var ready = false, failed = false, loading = null, need = true, visible = true, walking = false;
  var cut = 0.05, buildStart = 0, night = 0, nightGoal = 0;
  var tNow = 0, tGoal = 0, sway = 0, swayGoal = 0;
  // Free walk
  var W = { mode: "walk", x: 2.75, y: 0.75, z: 1.5, yaw: -32 * DEG, pit: -14 * DEG, zoom: 1, az: DOLL.az, el: DOLL.el, path: [], tour: 0, film: false };
  var keys = {}, pointers = new Map(), moved = 0, pinch = 0;

  var dot = function (a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; };
  var cross = function (a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; };
  var mix = function (a, b, f) { return a + (b - a) * f; };
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  var smooth = function (f) { f = clamp(f, 0, 1); return f * f * f * (f * (f * 6 - 15) + 10); };
  function turn(a, b, f) { var d = (b - a) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return a + d * f; }

  /* ---------- Cameras ----------
     Every view is one shape: eye, yaw, pitch, half-height of the lens (ty)
     and an offset (ox, oy) that slides the picture off centre. */
  function fitTo(el, tan) {
    // Size and place the model inside the box that CSS gives it, so the
    // loading picture and the live model line up exactly.
    var h = stage.clientHeight, w = stage.clientWidth;
    if (!el) return { ty: tan, ox: 0, oy: 0 };
    var a = el.getBoundingClientRect(), b = stage.getBoundingClientRect(), side = Math.max(a.width, 1);
    return { ty: tan * h / side, ox: (a.left + a.width / 2 - b.left) / w * 2 - 1, oy: 1 - (a.top + a.height / 2 - b.top) / h * 2 };
  }
  function orbit(az, el, dist, fit) {
    var h = Math.cos(el);
    return { x: CENTRE[0] + Math.sin(az) * h * dist, y: CENTRE[1] - Math.cos(az) * h * dist, z: CENTRE[2] + Math.sin(el) * dist, yaw: -az, pit: -el, ty: fit.ty, ox: fit.ox, oy: fit.oy };
  }
  function lens() {
    var as = stage.clientWidth / stage.clientHeight;
    return as > 1 ? Math.tan(41 * DEG) / Math.min(as, 1.9) : Math.tan(38 * DEG);
  }
  function tourAt(i) {
    var T = S.tour; i = clamp(i, 0, T.length - 1.001);
    var a = T[i | 0], b = T[(i | 0) + 1], f = i % 1;
    return { x: mix(a[0], b[0], f), y: mix(a[1], b[1], f), z: mix(a[2], b[2], f), yaw: turn(a[3], b[3], f), pit: mix(a[4], b[4], f), ty: lens(), ox: 0, oy: 0 };
  }
  function pathAt(t) {
    // Smooth curve through the points above
    var i = clamp(Math.floor(t), 0, PATH.length - 2), f = t - i;
    var a = PATH[Math.max(i - 1, 0)], b = PATH[i], c = PATH[i + 1], d = PATH[Math.min(i + 2, PATH.length - 1)];
    var tall = stage.clientWidth < stage.clientHeight, yaw = function (p) { var n = PATH.indexOf(p); return tall && n in PORTRAIT_YAW ? [p[0], p[1], PORTRAIT_YAW[n], p[3]] : p; };
    a = yaw(a); b = yaw(b); c = yaw(c); d = yaw(d);
    var v = [0, 1, 2, 3].map(function (k) { return b[k] + 0.5 * f * (c[k] - a[k] + f * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k] + f * (3 * (b[k] - c[k]) + d[k] - a[k]))); });
    return { x: v[0], y: v[1], z: 1.5, yaw: v[2] * DEG, pit: v[3] * DEG, ty: lens(), ox: 0, oy: 0 };
  }
  function chapterCam(name) {
    if (name === "hero") return orbit(DOLL.az + sway, DOLL.el, DOLL.dist, fitTo(frameDoll, DOLL.tan));
    if (name === "plan") return orbit(0, Math.PI / 2 - 0.0001, PLAN.dist, fitTo(framePlan, PLAN.tan));
    return pathAt(STOPS[name]);
  }
  function between(a, b, f) {
    return { x: mix(a.x, b.x, f), y: mix(a.y, b.y, f), z: mix(a.z, b.z, f), yaw: turn(a.yaw, b.yaw, f), pit: mix(a.pit, b.pit, f), ty: Math.exp(mix(Math.log(a.ty), Math.log(b.ty), f)), ox: mix(a.ox, b.ox, f), oy: mix(a.oy, b.oy, f) };
  }
  function scrollCam(t) {
    var i = clamp(Math.floor(t), 0, chapters.length - 2), f = clamp(t - i, 0, 1);
    var a = chapters[i].getAttribute("data-chapter"), b = chapters[i + 1].getAttribute("data-chapter");
    if (calm) return chapterCam(f < 0.5 ? a : b);
    f = smooth((f - 0.12) / 0.76);
    if (a in STOPS && b in STOPS) return pathAt(mix(STOPS[a], STOPS[b], f));
    return between(chapterCam(a), chapterCam(b), f);
  }
  function walkCam() {
    if (W.mode === "doll" || W.mode === "plan") {
      var side = Math.min(stage.clientWidth * 1.12, stage.clientHeight * 0.92);
      var p = W.mode === "plan" ? PLAN : DOLL, fit = { ty: p.tan * W.zoom * stage.clientHeight / side, ox: 0, oy: 0 };
      return W.mode === "plan" ? orbit(0, Math.PI / 2 - 0.0001, p.dist, fit) : orbit(W.az, W.el, p.dist, fit);
    }
    return { x: W.x, y: W.y, z: W.z, yaw: W.yaw, pit: W.pit, ty: lens() * W.zoom, ox: 0, oy: 0 };
  }
  function basis(c) {
    var cp = Math.cos(c.pit), f = [Math.sin(c.yaw) * cp, Math.cos(c.yaw) * cp, Math.sin(c.pit)];
    var r = [Math.cos(c.yaw), -Math.sin(c.yaw), 0];
    c.e = [c.x, c.y, c.z]; c.f = f; c.r = r; c.u = cross(r, f);
    c.tx = c.ty * stage.clientWidth / stage.clientHeight;
    return c;
  }
  function matrix(c) {
    var n = 0.04, F = 70, A = (F + n) / (F - n), B = -2 * F * n / (F - n);
    var X = c.r.map(function (v, i) { return v / c.tx + c.ox * c.f[i]; });
    var Y = c.u.map(function (v, i) { return v / c.ty + c.oy * c.f[i]; });
    var f = c.f, e = c.e;
    return new Float32Array([X[0], Y[0], A * f[0], f[0], X[1], Y[1], A * f[1], f[1], X[2], Y[2], A * f[2], f[2], -dot(X, e), -dot(Y, e), -A * dot(f, e) + B, -dot(f, e)]);
  }

  /* ---------- Drawing ---------- */
  var BOX = [[[0, 0, 0], [3.1, 4.14, 2.7]], [[0, 0, 0], [5.06, 2.38, 2.7]], [[3.2, 2.5, 0], [6.79, 6.01, 2.67]], [[0.65, 4.36, 0], [2.45, 6.3, 2.76]]];

  function draw() {
    var dpr = Math.min(window.devicePixelRatio || 1, innerWidth < 860 ? 1.75 : 2);
    var w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    var c = basis(walking ? walkCam() : scrollCam(tNow)), outside = c.z > 2.6;
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(prog);
    gl.uniformMatrix4fv(loc.M, false, matrix(c));
    gl.uniform3fv(loc.eye, c.e);
    gl.uniform1f(loc.cut, cut);
    gl.uniform1f(loc.night, night);
    gl.bindVertexArray(vao);
    var pk = -1;
    S.groups.forEach(function (g) {
      if (g[0] && outside) return; // no ceilings when looking in from above
      var k = g[1], q = S.mats[g[2]];
      if (k !== pk) {
        pk = k; gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_CUBE_MAP, envs[k]);
        gl.uniform3fv(loc.b0, BOX[k][0]); gl.uniform3fv(loc.b1, BOX[k][1]); gl.uniform3fv(loc.pr, S.probes[k]);
      }
      gl.uniform3fv(loc.col, q.col); gl.uniform3fv(loc.ecol, q.ecol);
      gl.uniform1f(loc.rough, q.metal > 0.5 ? Math.min(q.rough, 0.3) : q.rough);
      gl.uniform1f(loc.metal, q.metal); gl.uniform1f(loc.spec, q.spec); gl.uniform1f(loc.es, q.es);
      gl.uniform1i(loc.lampy, /^(shade|screen|blue|cyan)$/.test(q.name) ? 1 : 0);
      gl.uniform1i(loc.tx, q.tex ? 1 : 0);
      if (q.tex) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex[q.tex]); }
      gl.drawElements(gl.TRIANGLES, g[4], gl.UNSIGNED_INT, g[3] * 4);
    });
    labels(c, outside);
  }

  var tags = ROOMS.map(function (r) {
    var d = document.createElement("div"), b = document.createElement("b");
    d.className = "room-tag"; b.textContent = r[0]; d.appendChild(b); d.appendChild(document.createTextNode(r[1]));
    tagsEl.appendChild(d); return d;
  });
  function labels(c, outside) {
    var show = outside && (walking || tNow > chapters.length - 1.3);
    tagsEl.classList.toggle("is-on", show);
    if (show) tags.forEach(function (t, i) {
      var p = ROOMS[i][2], d = [p[0] - c.x, p[1] - c.y, p[2] - c.z], z = dot(d, c.f);
      var x = dot(d, c.r) / z / c.tx + c.ox, y = dot(d, c.u) / z / c.ty + c.oy;
      t.style.transform = "translate(" + ((x * 0.5 + 0.5) * stage.clientWidth).toFixed(1) + "px," + ((0.5 - y * 0.5) * stage.clientHeight).toFixed(1) + "px) translate(-50%,-50%)";
    });
    if (walking) {
      var r = ROOMS.find(function (r) { return W.x >= r[3][0] && W.x < r[3][1] && W.y >= r[3][2] && W.y < r[3][3]; });
      var text = outside ? "The whole apartment" : r ? r[0] : "";
      if (statusEl.textContent !== text) statusEl.textContent = text;
    }
  }

  /* ---------- Scroll ---------- */
  function readScroll() {
    var mid = innerHeight / 2, c = chapters.map(function (el) { var r = el.getBoundingClientRect(); return r.top + r.height / 2; });
    // The first chapter counts as fully seen at the top of the page
    c[0] = Math.min(c[0], chapters[0].getBoundingClientRect().top + mid);
    var t = 0;
    for (var i = 0; i < c.length - 1; i++) if (mid >= c[i]) t = i + clamp((mid - c[i]) / (c[i + 1] - c[i]), 0, 1);
    tGoal = t;
    var active = chapters[Math.round(t)].getAttribute("data-chapter");
    if (home.getAttribute("data-active") !== active) { home.setAttribute("data-active", active); still(active); }
    nightGoal = clamp(1 - Math.abs(t - filmIndex) * 2.2, 0, 1);
    nightGoal = smooth(nightGoal * 1.5);
    visible = home.getBoundingClientRect().bottom > 0;
    need = true;
  }
  var filmIndex = chapters.findIndex(function (c) { return c.getAttribute("data-chapter") === "film"; });

  // Until the model is in (or if it cannot run) each chapter shows a still picture
  var stills = {};
  function still(name) {
    if (ready) return;
    var el = chapters.find(function (c) { return c.getAttribute("data-chapter") === name; }), src = el && el.getAttribute("data-still");
    if (src && !stills[name]) {
      var i = new Image(); i.alt = ""; i.src = src; i.className = "stage__still";
      stage.insertBefore(i, canvas); stills[name] = i;
    }
    // Let the new picture take its starting style first so it fades in
    requestAnimationFrame(function () { Object.keys(stills).forEach(function (k) { stills[k].classList.toggle("is-on", k === name); }); });
  }

  /* ---------- Frame loop ---------- */
  var last = 0;
  function tick(now) {
    requestAnimationFrame(tick);
    var dt = Math.min((now - last) / 1000, 0.05); last = now;
    if (!ready || document.hidden || (!visible && !walking)) return;
    if (buildStart) {
      var f = clamp((now - buildStart) / 2600, 0, 1);
      cut = mix(0.05, 3, 1 - Math.pow(1 - f, 2.4)); need = true;
      if (f >= 1) { buildStart = 0; cut = 99; }
    }
    if (walking) moveWalker(dt);
    else {
      var d = tGoal - tNow;
      if (Math.abs(d) > 0.0004) { tNow += calm ? d : d * (1 - Math.exp(-dt * 7)); need = true; } else tNow = tGoal;
      if (!calm && tNow < 0.9) {
        var goal = swayGoal + Math.sin(now / 5200) * 0.07;
        sway += (goal - sway) * (1 - Math.exp(-dt * 3)); need = true;
      }
    }
    var ng = walking ? (W.film ? 1 : 0) : nightGoal;
    if (Math.abs(ng - night) > 0.002) { night = calm ? ng : night + (ng - night) * (1 - Math.exp(-dt * 5)); need = true; }
    if (need) { need = false; draw(); }
  }

  /* ---------- Free walk ---------- */
  function inside(x, y) { return AREA.some(function (a) { return x >= a[0] && x <= a[1] && y >= a[2] && y <= a[3]; }); }

  function moveWalker(dt) {
    if (W.mode === "tour") {
      var c = tourAt(W.tour * 5);
      W.x = c.x; W.y = c.y; W.z = c.z; W.yaw = c.yaw; W.pit = c.pit; W.tour += dt; need = true;
      if (W.tour * 5 >= S.tour.length - 1.01) setMode("walk");
      return;
    }
    if (W.mode !== "walk") return;
    var mv = (keys.f ? 1 : 0) - (keys.b ? 1 : 0), sd = (keys.sr ? 1 : 0) - (keys.sl ? 1 : 0), tr = (keys.r ? 1 : 0) - (keys.l ? 1 : 0);
    if (tr) { W.yaw += tr * 1.6 * dt; need = true; }
    if (mv || sd) {
      W.path = [];
      var s = 1.5 * dt, X = W.x + (Math.sin(W.yaw) * mv + Math.cos(W.yaw) * sd) * s, Y = W.y + (Math.cos(W.yaw) * mv - Math.sin(W.yaw) * sd) * s;
      if (inside(X, Y)) { W.x = X; W.y = Y; } else if (inside(X, W.y)) W.x = X; else if (inside(W.x, Y)) W.y = Y;
      need = true;
    } else if (W.path.length) {
      var p = W.path[0], dx = p[0] - W.x, dy = p[1] - W.y, l = Math.hypot(dx, dy), st = 1.7 * dt;
      if (l <= st || calm) { W.x = p[0]; W.y = p[1]; W.path.shift(); } else { W.x += dx / l * st; W.y += dy / l * st; }
      need = true;
    }
  }

  // Shortest way across the floor on a 10 cm grid, then straightened
  function route(x, y) {
    var GW = 70, GH = 66, id = function (i, j) { return j * GW + i; };
    var pv = new Int32Array(GW * GH).fill(-1), Q = [id(Math.round(W.x * 10), Math.round(W.y * 10))];
    var g = id(Math.round(x * 10), Math.round(y * 10)); pv[Q[0]] = Q[0];
    for (var k = 0; k < Q.length && Q[k] !== g; k++) {
      var c = Q[k], i = c % GW, j = (c / GW) | 0;
      [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(function (o) {
        var a = i + o[0], b = j + o[1];
        if (a >= 0 && a < GW && b >= 0 && b < GH && pv[id(a, b)] < 0 && inside(a / 10, b / 10)) { pv[id(a, b)] = c; Q.push(id(a, b)); }
      });
    }
    if (pv[g] < 0) return;
    var P = [[x, y]], n = g;
    while (pv[n] !== n) { n = pv[n]; P.unshift([n % GW / 10, ((n / GW) | 0) / 10]); }
    var clear = function (a, b) {
      var m = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 25);
      for (var k = 0; k <= m; k++) if (!inside(a[0] + (b[0] - a[0]) * k / m, a[1] + (b[1] - a[1]) * k / m)) return false;
      return true;
    };
    var out = [], from = [W.x, W.y], s = 0;
    while (s < P.length - 1) { var e = P.length - 1; while (e > s + 1 && !clear(from, P[e])) e--; out.push(P[e]); from = P[e]; s = e; }
    W.path = out.length ? out : [[x, y]]; need = true;
  }
  function tapFloor(px, py) {
    if (W.mode !== "walk") return;
    var c = basis(walkCam()), x = (px / stage.clientWidth * 2 - 1) * c.tx, y = (1 - py / stage.clientHeight * 2) * c.ty;
    var d = c.f.map(function (v, i) { return v + c.r[i] * x + c.u[i] * y; });
    if (d[2] > -0.05) return;
    var t = -c.z / d[2], X = c.x + d[0] * t, Y = c.y + d[1] * t, best = null, bd = 0.8;
    if (!inside(X, Y)) {
      AREA.forEach(function (a) { var u = clamp(X, a[0], a[1]), v = clamp(Y, a[2], a[3]), q = Math.hypot(u - X, v - Y); if (q < bd) { bd = q; best = [u, v]; } });
      if (!best) return;
      X = best[0]; Y = best[1];
    }
    route(X, Y);
  }

  var hintEl = home.querySelector("[data-walk-hint]"), hintTimer;
  var coarse = matchMedia("(pointer: coarse)").matches;
  var HINTS = {
    walk: coarse ? "Drag to look around. Tap the floor to walk there." : "Drag to look around. Click the floor or use the arrow keys to walk.",
    doll: "Drag to turn the model. " + (coarse ? "Pinch" : "Scroll") + " to zoom.",
    plan: "Room sizes are estimated from video.",
    tour: ""
  };
  function hint(t) { hintEl.textContent = t; hintEl.classList.toggle("is-on", !!t); clearTimeout(hintTimer); hintTimer = setTimeout(function () { hintEl.classList.remove("is-on"); }, 5500); }

  function setMode(m) {
    W.mode = m; W.path = []; W.zoom = 1;
    if (m === "tour") W.tour = 0;
    if (m === "walk") W.z = 1.5;
    walker.querySelectorAll("[data-mode]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-mode") === m)); });
    hint(HINTS[m]); need = true;
  }
  var fade = home.querySelector("[data-fade]");
  function goTo(i) {
    fade.classList.add("is-on");
    setTimeout(function () {
      var v = VIEWS[i];
      setMode("walk"); W.x = v[1]; W.y = v[2]; W.yaw = v[3] * DEG; W.pit = v[4] * DEG; need = true;
      fade.classList.remove("is-on");
    }, calm ? 0 : 220);
  }
  var roomsEl = walker.querySelector("[data-rooms]");
  VIEWS.forEach(function (v, i) {
    var b = document.createElement("button"); b.type = "button"; b.textContent = v[0];
    b.addEventListener("click", function () { goTo(i); }); roomsEl.appendChild(b);
  });
  walker.querySelectorAll("[data-mode]").forEach(function (b) {
    b.addEventListener("click", function () { var m = b.getAttribute("data-mode"); setMode(m === "tour" && W.mode === "tour" ? "walk" : m); });
  });
  var filmBtn = walker.querySelector("[data-film]");
  filmBtn.addEventListener("click", function () {
    W.film = !W.film; filmBtn.setAttribute("aria-pressed", String(W.film));
    if (W.film && !(W.mode === "walk" && W.x < 3.1 && W.y < 4.2) && W.mode !== "doll") goTo(1);
    need = true;
  });

  var opener = null;
  function others() {
    return Array.prototype.filter.call(document.querySelectorAll("body > *, main > *, [data-home3d] > *"), function (el) {
      return !el.contains(stage) && !/^(SCRIPT|SVG|svg)$/.test(el.tagName);
    });
  }
  function openWalk(e) {
    opener = e && e.currentTarget;
    if (failed) return;
    load().then(function () {
      if (!ready || walking) return;
      walking = true; W.film = false; filmBtn.setAttribute("aria-pressed", "false");
      buildStart = 0; cut = 99;
      document.documentElement.classList.add("is-walking");
      walker.hidden = false;
      others().forEach(function (el) { el.inert = true; });
      var v = VIEWS[0]; W.x = v[1]; W.y = v[2]; W.yaw = v[3] * DEG; W.pit = v[4] * DEG;
      setMode("walk");
      walker.querySelector("[data-walk-close]").focus({ preventScroll: true });
    });
  }
  function closeWalk() {
    if (!walking) return;
    walking = false; walker.hidden = true; for (var k in keys) delete keys[k];
    document.documentElement.classList.remove("is-walking");
    others().forEach(function (el) { el.inert = false; });
    readScroll(); tNow = tGoal; need = true;
    leave();
  }
  openers.forEach(function (b) { b.addEventListener("click", openWalk); });
  walker.querySelector("[data-walk-close]").addEventListener("click", closeWalk);

  canvas.addEventListener("pointerdown", function (e) {
    if (!walking) return;
    canvas.setPointerCapture(e.pointerId); pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.size === 1) moved = 0;
    pinch = 0;
    if (W.mode === "tour") setMode("walk");
  });
  canvas.addEventListener("pointermove", function (e) {
    var p = pointers.get(e.pointerId); if (!p) return;
    var dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
    if (pointers.size === 2) {
      var v = Array.from(pointers.values()), d = Math.hypot(v[0][0] - v[1][0], v[0][1] - v[1][1]);
      if (pinch) zoom(pinch / d); pinch = d; moved = 99;
    } else if (W.mode === "walk") {
      var k = 2 * lens() * W.zoom / stage.clientHeight; W.yaw -= dx * k; W.pit = clamp(W.pit + dy * k, -1.3, 1.3);
    } else if (W.mode === "doll") { W.az -= dx * 0.006; W.el = clamp(W.el + dy * 0.005, 0.35, 1.5); }
    need = true;
  });
  function release(e) { if (pointers.delete(e.pointerId) && !pointers.size && moved < 8 && e.type === "pointerup") tapFloor(e.clientX, e.clientY); }
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);
  function zoom(k) { W.zoom = clamp(W.zoom * k, 0.4, W.mode === "walk" ? 1.35 : 1.3); need = true; }
  canvas.addEventListener("wheel", function (e) { if (!walking) return; e.preventDefault(); zoom(Math.exp(e.deltaY * 0.0011)); }, { passive: false });

  var KM = { ArrowUp: "f", KeyW: "f", ArrowDown: "b", KeyS: "b", ArrowLeft: "l", ArrowRight: "r", KeyA: "sl", KeyD: "sr" };
  addEventListener("keydown", function (e) {
    if (!walking) return;
    if (e.key === "Escape") { closeWalk(); return; }
    var k = KM[e.code]; if (!k || e.metaKey || e.ctrlKey) return;
    if (W.mode === "tour") setMode("walk");
    keys[k] = 1; need = true; if (e.code.indexOf("Arrow") === 0) e.preventDefault();
  });
  addEventListener("keyup", function (e) { delete keys[KM[e.code]]; });
  addEventListener("blur", function () { for (var k in keys) delete keys[k]; });
  addEventListener("scroll", readScroll, { passive: true });
  addEventListener("resize", readScroll);
  if (matchMedia("(hover: hover)").matches) {
    addEventListener("pointermove", function (e) { swayGoal = (e.clientX / innerWidth - 0.5) * -0.34; }, { passive: true });
  }

  /* ---------- Loading ---------- */
  // One quiet retry, so a single dropped request does not cost the whole model
  function again(job) { return function (x) { return job(x).catch(function () { return new Promise(function (ok) { setTimeout(ok, 700); }).then(function () { return job(x); }); }); }; }
  var image = again(function (n) { return new Promise(function (ok, no) { var i = new Image(); i.onload = function () { ok(i); }; i.onerror = function () { no(Error(n)); }; i.src = DIR + n; }); });
  var geometry = again(function () {
    // home.bin is gzip-packed to keep the download small
    return fetch(DIR + "home.bin").then(function (r) {
      if (!r.ok) throw Error("home.bin");
      var total = +r.headers.get("content-length") || 3.95e6, got = 0;
      var counted = r.body.pipeThrough(new TransformStream({ transform: function (c, ctl) { got += c.length; progress(got / total); ctl.enqueue(c); } }));
      return new Response(counted.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
    });
  });
  var labelTimer;
  function progress(f) {
    clearTimeout(labelTimer);
    var pc = Math.min(99, Math.round(f * 100));
    document.querySelectorAll("[data-walk-progress]").forEach(function (el) { el.textContent = pc + "%"; });
  }
  function shader(t, s) {
    var x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x);
    if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(x));
    return x;
  }
  function pixels(i, x, y, w, h) {
    var c = document.createElement("canvas"), cx = c.getContext("2d", { willReadFrequently: true });
    c.width = w; c.height = h; cx.drawImage(i, -x, -y); return cx.getImageData(0, 0, w, h);
  }
  function setState(s) {
    document.documentElement.setAttribute("data-3d", s);
    // No live model: swap the bare floor plan for a finished picture of the home
    if (s === "failed" || s === "idle") frameDoll.src = frameDoll.getAttribute("data-full");
  }

  function load() {
    if (loading) return loading;
    setState("loading");
    loading = start().then(function () {
      ready = true; setState("ready"); readScroll(); tNow = tGoal;
      if (calm || tNow > 0.5) cut = 99; else buildStart = performance.now() + 350;
      draw();
      canvas.classList.add("is-on");
      setTimeout(function () { Object.keys(stills).forEach(function (k) { stills[k].remove(); }); stills = {}; }, 900);
    }).catch(function (err) {
      document.querySelector(".loading p").textContent="3D is unavailable in this browser. You can still view the photos."; failed = true; setState("failed"); if (window.console) console.warn("3D view unavailable:", err && err.message);
    });
    return loading;
  }

  function start() {
    gl = canvas.getContext("webgl2", { antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: "high-performance" });
    if (!gl || !("DecompressionStream" in window)) return Promise.reject(Error("WebGL 2 is not available"));
    canvas.addEventListener("webglcontextlost", function (e) { e.preventDefault(); ready = false; failed = true; closeWalk(); canvas.classList.remove("is-on"); setState("failed"); still(home.getAttribute("data-active")); });
    prog = gl.createProgram();
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return Promise.reject(Error(gl.getProgramInfoLog(prog)));
    ["M", "lo", "ex", "eye", "col", "ecol", "b0", "b1", "pr", "rough", "metal", "spec", "es", "tx", "T", "LM", "E", "G", "cut", "night", "lampy"].forEach(function (u) { loc[u] = gl.getUniformLocation(prog, u); });
    var names, four = [0, 1, 2, 3];
    var scene = again(function () { return fetch(DIR + "scene.json").then(function (r) { if (!r.ok) throw Error("scene.json"); return r.json(); }); });
    return scene().then(function (s) {
      S = s;
      names = Array.from(new Set(S.mats.map(function (m) { return m.tex; }).filter(Boolean)));
      return Promise.all([geometry(), Promise.all(names.map(function (n) { return image(n + ".jpg"); })), Promise.all(four.map(function (k) { return image("lm" + k + ".webp"); })), Promise.all(four.map(function (k) { return image("env" + k + ".jpg"); })), image("lut.png")]);
    }).then(function (r) { upload(names, r[0], r[1], r[2], r[3], r[4]); });
  }

  function upload(names, buf, ti, li, ei, lu) {
    var n = S.nv, o = 0;
    vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    function attr(l, sz, ty, nrm, by) {
      var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(buf, o, n * by), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, sz, ty, nrm, by, 0); o += n * by;
    }
    attr(0, 3, gl.UNSIGNED_SHORT, true, 8); attr(1, 3, gl.BYTE, true, 4); attr(2, 2, gl.FLOAT, false, 8); attr(3, 2, gl.UNSIGNED_SHORT, true, 4); attr(4, 4, gl.UNSIGNED_BYTE, true, 4);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint8Array(buf, o, S.ni * 4), gl.STATIC_DRAW);

    var A = gl.TEXTURE_2D_ARRAY, C = gl.TEXTURE_CUBE_MAP, an = gl.getExtension("EXT_texture_filter_anisotropic");
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    names.forEach(function (k, i) {
      var t = tex[k] = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, ti[i]); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      if (an) gl.texParameteri(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    });
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    var Z = 1536, row = Z * 4;
    lmT = gl.createTexture(); gl.bindTexture(A, lmT); gl.texStorage3D(A, 1, gl.RGBA8, Z, Z, 4);
    li.forEach(function (m, i) {
      var d = pixels(m, 0, 0, Z, Z).data, f = new Uint8Array(d.length);
      for (var y = 0; y < Z; y++) f.set(d.subarray(y * row, y * row + row), (Z - 1 - y) * row);
      gl.texSubImage3D(A, 0, 0, 0, i, Z, Z, 1, gl.RGBA, gl.UNSIGNED_BYTE, f);
    });
    [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(function (p) { gl.texParameteri(A, p[0], p[1]); });
    envs = ei.map(function (m) {
      var t = gl.createTexture(); gl.bindTexture(C, t);
      for (var f = 0; f < 6; f++) gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, pixels(m, f * 640, 0, 640, 640));
      gl.generateMipmap(C); gl.texParameteri(C, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); return t;
    });
    var d = pixels(lu, 0, 0, 2304, 48).data, v = new Uint8Array(48 * 48 * 48 * 4);
    for (var b = 0; b < 48; b++) for (var g = 0; g < 48; g++) for (var r = 0; r < 48; r++) {
      var s = (b * 2304 + g * 48 + r) * 4, q = ((b * 48 + g) * 48 + r) * 4;
      for (var k = 0; k < 4; k++) v[q + k] = d[s + k];
    }
    lutT = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, lutT);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, 48, 48, 48, 0, gl.RGBA, gl.UNSIGNED_BYTE, v);
    [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach(function (p) { gl.texParameteri(gl.TEXTURE_3D, p, gl.LINEAR); });
    [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R].forEach(function (p) { gl.texParameteri(gl.TEXTURE_3D, p, gl.CLAMP_TO_EDGE); });

    gl.useProgram(prog);
    gl.uniform1i(loc.T, 0); gl.uniform1i(loc.LM, 1); gl.uniform1i(loc.E, 2); gl.uniform1i(loc.G, 3);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(A, lmT); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_3D, lutT);
    gl.uniform3fv(loc.lo, S.lo); gl.uniform3fv(loc.ex, [S.hi[0] - S.lo[0], S.hi[1] - S.lo[1], S.hi[2] - S.lo[2]]);
    gl.enable(gl.DEPTH_TEST);
  }

  function leave(){parent.postMessage("close-tour",location.origin);}
  document.getElementById("back").onclick=leave;
  window.addEventListener("keydown",function(e){if(e.key==="Escape")leave();});
  readScroll();
  requestAnimationFrame(tick);
  openWalk();
})();
