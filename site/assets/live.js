// Live video page: a drawn onboard picture on a canvas, and the overlay as HTML on top of it.
// Speed, gear, revs, position and lean all come from the real lap in lap-data.js; the lean angle
// is worked out from speed and corner radius.
(() => {
  "use strict";
  const lap = window.MAKO_LAP;
  const el = (id) => document.getElementById(id);
  const canvas = el("live-scene"), player = el("player");
  if (!lap || !canvas) return;
  const ctx = canvas.getContext("2d");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const texts = JSON.parse(el("i18n-js")?.textContent || "{}");

  // ---------- the circuit in metres ----------
  const SCALE = 0.3746; // metres per tenth of a drawing unit: the length driven / the length drawn
  const N = lap.x.length;
  const wrap = (i, n) => ((i % n) + n) % n;
  const smooth = (values, passes) => {
    let v = values;
    for (let p = 0; p < passes; p++) v = v.map((_, i) => (v[wrap(i - 1, v.length)] + 2 * v[i] + v[wrap(i + 1, v.length)]) / 4);
    return v;
  };
  const spline = (v, t) => {
    const i = Math.floor(t), f = t - i;
    const a = v[wrap(i - 1, N)], b = v[wrap(i, N)], c = v[wrap(i + 1, N)], d = v[wrap(i + 2, N)];
    return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
  };
  const X = smooth(lap.x.map((v) => v * SCALE), 3), Y = smooth(lap.y.map((v) => v * SCALE), 3);

  // Points every STEP metres, with the direction and the curvature there.
  const STEP = 4, HALF = 6;
  const fine = [];
  for (let i = 0; i < N * 12; i++) fine.push([spline(X, i / 12), spline(Y, i / 12)]);
  const at = [0];
  for (let i = 1; i <= fine.length; i++) {
    const a = fine[i - 1], b = fine[i % fine.length];
    at.push(at[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const length = at[fine.length];
  const M = Math.round(length / STEP);
  const pts = [];
  for (let k = 0, i = 0; k < M; k++) {
    const s = (k * length) / M;
    while (at[i + 1] < s) i++;
    const f = (s - at[i]) / (at[i + 1] - at[i] || 1), a = fine[i], b = fine[(i + 1) % fine.length];
    pts.push({ x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f });
  }
  const turn = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
  pts.forEach((p, i) => {
    const a = pts[wrap(i - 2, M)], b = pts[wrap(i + 2, M)];
    p.h = Math.atan2(b.y - a.y, b.x - a.x);
  });
  const bend = smooth(pts.map((p, i) => turn(pts[wrap(i - 3, M)].h, pts[wrap(i + 3, M)].h) / (6 * STEP)), 8);
  pts.forEach((p, i) => {
    p.c = bend[i];
    p.nx = -Math.sin(p.h); // to the right of the direction of travel
    p.ny = Math.cos(p.h);
  });

  // Trees, away from the track; the same ones on every visit.
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const trees = [];
  for (let i = 0; i < M; i += 1) {
    const p = pts[i], side = random() < 0.5 ? -1 : 1, off = side * (26 + random() * 60);
    const t = { x: p.x + p.nx * off, y: p.y + p.ny * off, r: 0, tall: 9 + random() * 7 };
    t.r = t.tall * (0.32 + random() * 0.08);
    t.leaves = Array.from({ length: 7 }, (_, n) => [(n % 3) * 0.55 - 0.55 + random() * 0.2, 0.42 + Math.floor(n / 3) * 0.2 + random() * 0.08, 0.42 + random() * 0.22]);
    if (pts.every((q) => (q.x - t.x) ** 2 + (q.y - t.y) ** 2 > 22 * 22)) trees.push(t);
  }

  // ---------- the state at one moment ----------
  const lerp = (v, i, f) => v[wrap(i, N)] * (1 - f) + v[wrap(i + 1, N)] * f;
  function stateAt(time) {
    const t = (time / lap.dur) * N, i = Math.floor(t), f = t - i;
    const x = spline(X, t), y = spline(Y, t);
    const e = 0.35;
    const h = Math.atan2(spline(Y, t + e) - spline(Y, t - e), spline(X, t + e) - spline(X, t - e));
    // the nearest track point is close to the same share of points passed
    let near = 0, best = Infinity;
    for (let k = 0; k < M; k++) {
      const d = (pts[k].x - x) ** 2 + (pts[k].y - y) ** 2;
      if (d < best) (best = d), (near = k);
    }
    const spd = lerp(lap.spd, i, f), v = spd / 3.6;
    const lean = Math.max(-0.95, Math.min(0.95, Math.atan((v * v * pts[near].c) / 9.81)));
    return { x, y, h, near, spd, lean, rpm: lerp(lap.rpm, i, f) * 10, gear: lap.gear[wrap(i, N)], g: lerp(lap.g, i, f) / 100, time };
  }

  // ---------- the picture ----------
  const EYE = 1.25, NEARZ = 0.7, FAR = 420;
  let W = 0, H = 0, F = 0, hy = 0;
  function resize() {
    const r = canvas.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2);
    if (!r.width) return;
    canvas.width = Math.round(r.width * d);
    canvas.height = Math.round(r.height * d);
    W = r.width;
    H = r.height;
    F = W * 0.62;
    hy = H * 0.44;
    ctx.setTransform(d, 0, 0, d, 0, 0);
  }
  const mixFog = (rgb, z) => {
    const k = Math.min(1, z / FAR) ** 0.7 * 0.8;
    return `rgb(${rgb.map((c, i) => Math.round(c + ([106, 62, 46][i] - c) * k)).join(",")})`;
  };

  function drawScene(s) {
    const cos = Math.cos(s.h), sin = Math.sin(s.h);
    const cam = (x, y) => [(x - s.x) * -sin + (y - s.y) * cos, (x - s.x) * cos + (y - s.y) * sin]; // right, ahead
    const quad = (corners, up = 0) => {
      // clipped against the near plane, then projected
      const out = [];
      for (let i = 0; i < corners.length; i++) {
        const a = corners[i], b = corners[(i + 1) % corners.length];
        if (a[1] >= NEARZ) out.push(a);
        if (a[1] >= NEARZ !== b[1] >= NEARZ) {
          const f = (NEARZ - a[1]) / (b[1] - a[1]);
          out.push([a[0] + (b[0] - a[0]) * f, NEARZ]);
        }
      }
      if (out.length < 3) return false;
      ctx.beginPath();
      out.forEach(([r, z], i) => ctx[i ? "lineTo" : "moveTo"](W / 2 + (r / z) * F, hy + ((EYE - up) / z) * F));
      ctx.closePath();
      return true;
    };

    ctx.save();
    ctx.clearRect(0, 0, W, H);
    // the camera leans with the motorcycle, so the horizon tilts the other way
    ctx.translate(W / 2, hy);
    ctx.rotate(-s.lean * 0.62);
    ctx.translate(-W / 2, -hy + s.g * 5);

    const R = W * 1.2;
    const sky = ctx.createLinearGradient(0, hy - H * 0.75, 0, hy);
    sky.addColorStop(0, "#15161f");
    sky.addColorStop(0.5, "#47303a");
    sky.addColorStop(0.85, "#b0532f");
    sky.addColorStop(1, "#ffab5e");
    ctx.fillStyle = sky;
    ctx.fillRect(-R, hy - R, W + 2 * R, R + 1);
    // the sun and two rows of hills turn with the direction of travel
    const pan = (angle) => W / 2 + Math.tan(Math.max(-1.4, Math.min(1.4, turn(s.h, angle)))) * F;
    if (Math.abs(turn(s.h, -1.9)) < 1.35) {
      const sx = pan(-1.9), glow = ctx.createRadialGradient(sx, hy - 14, 2, sx, hy - 14, W * 0.3);
      glow.addColorStop(0, "rgba(255,240,205,1)");
      glow.addColorStop(0.07, "rgba(255,214,150,.85)");
      glow.addColorStop(1, "rgba(255,160,90,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(sx - W * 0.3, hy - W * 0.3, W * 0.6, W * 0.32);
    }
    [["#6a3b33", 0.05, 5], ["#37262a", 0.03, 11]].forEach(([colour, high, waves]) => {
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.moveTo(-R, hy + 2);
      for (let px = -R; px <= W + R; px += 14) {
        const a = s.h + Math.atan((px - W / 2) / F);
        ctx.lineTo(px, hy - W * high * (0.55 + 0.3 * Math.sin(a * waves) + 0.15 * Math.sin(a * waves * 3 + 1)));
      }
      ctx.lineTo(W + R, hy + 2);
      ctx.fill();
    });
    const ground = ctx.createLinearGradient(0, hy, 0, H * 1.1);
    ground.addColorStop(0, "#5c3d2c");
    ground.addColorStop(0.12, "#3b3a26");
    ground.addColorStop(1, "#1c2416");
    ctx.fillStyle = ground;
    ctx.fillRect(-R, hy, W + 2 * R, R);

    // track, far to near
    const seen = [];
    const back = 3;
    for (let k = 0; k < M; k++) {
      const p = pts[k];
      const [r, z] = cam(p.x, p.y);
      if (z > -STEP * back && z < FAR && Math.abs(r) < z * 1.6 + 40) seen.push([z, k]);
    }
    seen.sort((a, b) => b[0] - a[0]);
    const strip = (k, from, to, rgb, z) => {
      const a = pts[k], b = pts[(k + 1) % M];
      const c = (p, o) => cam(p.x + p.nx * o, p.y + p.ny * o);
      if (!quad([c(a, from), c(a, to), c(b, to), c(b, from)])) return;
      ctx.fillStyle = ctx.strokeStyle = mixFog(rgb, Math.max(z, 0));
      ctx.lineWidth = 0.7;
      ctx.fill();
      ctx.stroke();
    };
    for (const [z, k] of seen) if (k % 4 < 2) strip(k, -24, 24, [44, 52, 30], z);
    for (const [z, k] of seen) {
      strip(k, -HALF, HALF, k % 6 < 3 ? [50, 49, 53] : [55, 54, 58], z);
      const corner = Math.abs(pts[k].c) > 0.004, inside = Math.sign(pts[k].c);
      for (const side of [-1, 1]) {
        strip(k, side * (HALF - 0.35), side * (HALF - 0.12), [225, 222, 215], z);
        if (corner && z < 260) strip(k, side * HALF, side * (HALF + (side === inside ? 1.3 : 0.9)), k % 2 ? [214, 52, 32] : [232, 228, 220], z);
      }
      // rubber on the line taken
      strip(k, -0.9, 0.7, [46, 45, 49], z);
    }

    // trees
    const near = [];
    for (const t of trees) {
      const [r, z] = cam(t.x, t.y);
      if (z > 4 && z < FAR && Math.abs(r) < z * 1.5 + 20) near.push([z, r, t]);
    }
    near.sort((a, b) => b[0] - a[0]);
    for (const [z, r, t] of near) {
      const px = W / 2 + (r / z) * F, base = hy + (EYE / z) * F, high = (t.tall / z) * F, wide = (t.r / z) * F;
      ctx.fillStyle = mixFog([22, 26, 19], z);
      ctx.fillRect(px - wide * 0.07, base - high * 0.4, wide * 0.14, high * 0.4);
      ctx.beginPath();
      for (const [ox, oy, size] of t.leaves) {
        const cx = px + ox * wide, cy = base - oy * high, rad = size * wide;
        ctx.moveTo(cx + rad, cy);
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    ctx.restore();

    drawCockpit(s);
    const shade = ctx.createRadialGradient(W / 2, H * 0.45, H * 0.5, W / 2, H * 0.5, W * 0.66);
    shade.addColorStop(0, "rgba(0,0,0,0)");
    shade.addColorStop(1, "rgba(0,0,0,.5)");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, W, H);
  }

  // The fairing does not move: the camera is fixed to the motorcycle.
  function drawCockpit(s) {
    const shake = reduced ? 0 : Math.sin(s.time * 61) * s.spd * 0.0022;
    const u = W / 100;
    ctx.save();
    ctx.translate(W / 2, H + shake);
    ctx.scale(u, u);
    // screen
    ctx.beginPath();
    ctx.moveTo(-17, 0);
    ctx.bezierCurveTo(-15, -10, -9, -17.5, 0, -17.5);
    ctx.bezierCurveTo(9, -17.5, 15, -10, 17, 0);
    ctx.fillStyle = "rgba(20,20,26,.34)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255,190,140,.4)";
    ctx.lineWidth = 0.22;
    ctx.stroke();
    // fairing
    const paint = ctx.createLinearGradient(0, -9, 0, 0);
    paint.addColorStop(0, "#2a2a2f");
    paint.addColorStop(1, "#0b0b0d");
    ctx.fillStyle = paint;
    ctx.beginPath();
    ctx.moveTo(-30, 1);
    ctx.bezierCurveTo(-25, -4, -18, -6.5, -12, -6.8);
    ctx.bezierCurveTo(-6, -9.6, 6, -9.6, 12, -6.8);
    ctx.bezierCurveTo(18, -6.5, 25, -4, 30, 1);
    ctx.fill();
    ctx.strokeStyle = "#ff5a1f";
    ctx.lineWidth = 0.35;
    ctx.beginPath();
    ctx.moveTo(-27, -1.6);
    ctx.bezierCurveTo(-23, -4.2, -18, -5.5, -12.5, -5.8);
    ctx.moveTo(27, -1.6);
    ctx.bezierCurveTo(23, -4.2, 18, -5.5, 12.5, -5.8);
    ctx.stroke();
    ctx.restore();
  }

  // ---------- the overlay ----------
  const o = { time: el("ov-time"), dot: el("ov-dot"), lean: el("ov-lean"), arc: el("ov-lean-arc"), needle: el("ov-needle"), speed: el("ov-speed"), gear: el("ov-gear") };
  const revs = [...el("ov-revs").children];
  el("ov-track").setAttribute("d", "M" + lap.x.map((x, i) => `${x / 10} ${lap.y[i] / 10}`).join("L") + "Z");
  function drawOverlay(s) {
    const m = Math.floor(s.time / 60), rest = s.time - m * 60;
    o.time.textContent = `${m}:${(Math.floor(rest * 10) / 10).toFixed(1).padStart(4, "0")}`;
    o.speed.textContent = Math.round(s.spd);
    o.gear.textContent = s.gear;
    o.dot.setAttribute("cx", (s.x / SCALE / 10).toFixed(1));
    o.dot.setAttribute("cy", (s.y / SCALE / 10).toFixed(1));
    const deg = Math.round((s.lean * 180) / Math.PI);
    o.lean.textContent = Math.abs(deg) + "°";
    o.needle.setAttribute("transform", `rotate(${deg})`);
    o.arc.setAttribute("d", `M0 -46A46 46 0 0 ${deg < 0 ? 0 : 1} ${(Math.sin(s.lean) * 46).toFixed(1)} ${(-Math.cos(s.lean) * 46).toFixed(1)}`);
    const lit = Math.round(Math.max(0, Math.min(1, (s.rpm - 5500) / 8000)) * revs.length);
    revs.forEach((seg, i) => seg.classList.toggle("on", i < lit));
  }

  // ---------- running ----------
  let time = 27, paused = reduced, last = 0, visible = false, running = false;
  const show = () => {
    const s = stateAt(time);
    drawScene(s);
    drawOverlay(s);
  };
  const loop = (now) => {
    if (paused || !visible || document.hidden) {
      running = false;
      last = 0;
      return;
    }
    if (last) time = (time + Math.min((now - last) / 1000, 0.1)) % lap.dur;
    last = now;
    show();
    requestAnimationFrame(loop);
  };
  const wake = () => {
    if (!running && !paused && visible && !document.hidden) {
      running = true;
      requestAnimationFrame(loop);
    }
  };
  const play = el("live-play");
  const label = () => {
    play.textContent = paused ? texts.play || "Play" : texts.pause || "Pause";
    play.setAttribute("aria-pressed", String(paused));
  };
  play.addEventListener("click", () => {
    paused = !paused;
    label();
    wake();
  });
  const choices = [...document.querySelectorAll(".player-bar .tabs button")];
  choices.forEach((b) =>
    b.addEventListener("click", () => {
      player.dataset.overlay = b.dataset.overlay;
      choices.forEach((c) => c.setAttribute("aria-pressed", String(c === b)));
    }),
  );
  new IntersectionObserver((entries) => {
    visible = entries[entries.length - 1].isIntersecting;
    wake();
  }).observe(canvas);
  document.addEventListener("visibilitychange", wake);
  new ResizeObserver(() => {
    resize();
    if (W) show();
  }).observe(canvas);
  label();
})();
