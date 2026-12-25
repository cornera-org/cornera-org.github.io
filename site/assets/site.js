// Cornera site: the simulated lap on the hero device, the LED bar demo, the session illustration,
// the rev bar, the language prompt and scroll reveals. Page text comes from i18n/<lang>.json.
(() => {
  "use strict";
  const LEDS = 8;
  const GREEN = "#20d05a";
  const YELLOW = "#ffd60a";
  const RED = "#ff3b30";
  const BLUE = "#2f7bff";
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const readJson = (id) => {
    const node = document.getElementById(id);
    try {
      return node ? JSON.parse(node.textContent) : {};
    } catch {
      return {};
    }
  };
  const T = readJson("i18n-js");
  const numberLocale = document.documentElement.lang || "en";

  // Same rules as the device's LED bar: one colour for the whole bar,
  // yellow past 60% of the rev range, red past 85%, flashing at 5 Hz past 90%.
  function rpmFrame(portion, now) {
    if (portion <= 0) return { count: 0, colour: GREEN };
    const p = Math.min(portion, 1);
    if (p > 0.9 && !reduced) {
      return Math.floor(now / 100) % 2 === 0 ? { count: LEDS, colour: RED } : { count: 0, colour: RED };
    }
    const colour = p > 0.85 ? RED : p > 0.6 ? YELLOW : GREEN;
    return { count: p < 1 ? Math.ceil(p * LEDS) : LEDS, colour };
  }
  // One light per 100 ms against the best lap; nothing inside +/-100 ms.
  function lapFrame(deltaMs) {
    const abs = Math.abs(deltaMs);
    if (abs < 100) return { count: 0, colour: GREEN };
    return { count: Math.min(Math.floor(abs / 100), LEDS), colour: deltaMs > 0 ? RED : GREEN };
  }
  function mix(a, b, t) {
    const pa = a.match(/\w\w/g).map((h) => parseInt(h, 16));
    const pb = b.match(/\w\w/g).map((h) => parseInt(h, 16));
    return "#" + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, "0")).join("");
  }
  // Blue when cold, green in the window, red when hot. Example thresholds: 55, 90, 110 C on six lights.
  function tempFrame(c, now) {
    const cold = 55, ok = 90, hot = 110;
    let colour;
    if (c <= cold) colour = BLUE;
    else if (c < ok) colour = mix(BLUE, GREEN, (c - cold) / (ok - cold));
    else if (c < hot) colour = mix(GREEN, RED, (c - ok) / (hot - ok));
    else colour = RED;
    // As on the device: the bar grows from one light when cold to all of them when hot.
    const portion = Math.min(Math.max((c - cold) / (hot - cold), 0), 1);
    const count = Math.max(1, Math.ceil(portion * LEDS));
    // Too cold or too hot: the bar blinks once a second.
    if ((c <= cold || c >= hot) && !reduced && Math.floor(now / 500) % 2 === 1) return { count: 0, colour };
    return { count, colour };
  }

  // ---------- hero device ----------
  const heroLeds = [...document.querySelectorAll("#hero-leds circle")].reverse(); // fills from the bottom
  const el = (id) => document.getElementById(id);
  const dLap = el("d-lap"), dGear = el("d-gear"), dBest = el("d-best"), dLaps = el("d-laps");
  const dDelta = el("d-delta"), dG = el("d-g"), dClock = el("d-clock");

  let heroDrawn = "";
  function paintHero(frame) {
    const key = frame.count + frame.colour;
    if (key === heroDrawn) return;
    heroDrawn = key;
    heroLeds.forEach((led, i) => {
      const on = i < frame.count;
      led.setAttribute("fill", on ? frame.colour : "transparent");
      led.style.filter = on ? `drop-shadow(0 0 1.6px ${frame.colour})` : "";
    });
  }
  const fmtLap = (ms) => {
    const m = Math.floor(ms / 60000);
    const s = Math.floor((ms % 60000) / 1000);
    const t = Math.floor(ms % 1000);
    return `${m}:${String(s).padStart(2, "0")}.${String(t).padStart(3, "0")}`;
  };

  // A short loop of throttle, braking and a corner: [seconds, gear, rpm from, rpm to, long g, lat g].
  const SCRIPT = [
    [1.5, 2, 7200, 13400, 0.55, 0.1],
    [1.7, 3, 10400, 13500, 0.45, 0.0],
    [2.0, 4, 11000, 13600, 0.35, -0.05],
    [2.3, 5, 11500, 13300, 0.22, 0.0],
    [0.55, 4, 11800, 9800, -1.0, 0.05],
    [0.55, 3, 11000, 8600, -1.05, 0.2],
    [0.7, 2, 9800, 6800, -0.7, 0.7],
    [1.6, 2, 6800, 7200, 0.05, 1.05],
  ];
  const LOOP = SCRIPT.reduce((sum, s) => sum + s[0], 0);
  const RPM_MIN = 4000, RPM_MAX = 14000, LAP_MS = 102386;

  function sample(t) {
    let rest = t % LOOP;
    for (const [dur, gear, from, to, gx, gy] of SCRIPT) {
      if (rest < dur) {
        const k = rest / dur;
        return { gear, rpm: from + (to - from) * k, gx, gy };
      }
      rest -= dur;
    }
    return { gear: 2, rpm: 7000, gx: 0, gy: 0 };
  }

  window.makosim = { sample, rpmFrame }; // shared with the 3D viewer

  // Runs `frame` on every animation frame, but only while `target` is on screen and the tab
  // is showing. Loops that ran for the whole page kept phones too busy to follow the controls.
  function animateWhileVisible(target, frame) {
    let seen = false, running = false;
    const loop = (now) => {
      if (!seen || document.hidden) {
        running = false;
        return;
      }
      frame(now);
      requestAnimationFrame(loop);
    };
    const wake = () => {
      if (seen && !document.hidden && !running) {
        running = true;
        requestAnimationFrame(loop);
      }
    };
    if (!("IntersectionObserver" in window)) {
      seen = true;
      return wake();
    }
    new IntersectionObserver((entries) => {
      seen = entries[entries.length - 1].isIntersecting;
      wake();
    }).observe(target);
    document.addEventListener("visibilitychange", wake);
  }

  if (dLap) {
    const start = performance.now();
    const offset = 62418; // start mid-lap
    let best = LAP_MS, gx = 0, gy = 0, lastText = 0;
    const wall = new Date();
    const tick = (now) => {
      const elapsed = now - start;
      const total = elapsed + offset;
      const lapIndex = Math.floor(total / LAP_MS);
      const s = sample(elapsed / 1000);
      paintHero(rpmFrame((s.rpm - RPM_MIN) / (RPM_MAX - RPM_MIN), now));
      gx += (s.gx - gx) * 0.08;
      gy += (s.gy - gy) * 0.08;
      dG.setAttribute("cx", (715 + gy * 47).toFixed(1));
      dG.setAttribute("cy", (337 + gx * 47).toFixed(1));
      if (now - lastText > 45) {
        lastText = now;
        dLap.textContent = fmtLap(total % LAP_MS);
        dGear.textContent = s.gear;
        dLaps.textContent = 6 + lapIndex;
        if (lapIndex > 0) best = LAP_MS - 240;
        dBest.textContent = fmtLap(best);
        const delta = -0.24 + 0.17 * Math.sin(elapsed / 5200);
        dDelta.textContent = (delta < 0 ? "−" : "+") + Math.abs(delta).toFixed(2);
        const c = new Date(wall.getTime() + elapsed);
        dClock.textContent = c.toTimeString().slice(0, 8);
      }
    };
    if (reduced) paintHero({ count: 6, colour: YELLOW });
    else animateWhileVisible(dLap.closest("svg") || dLap, tick);
  }

  // ---------- LED bar demo ----------
  const demo = el("led-demo");
  if (demo) {
    const canvas = demo.querySelector(".led-strip canvas"), ctx = canvas.getContext("2d");
    const range = el("led-range"), out = el("led-out"), label = el("led-label"), hint = el("led-hint");
    const buttons = [...demo.querySelectorAll(".tabs button")];
    let mode = "rpm";
    const MODES = {
      rpm: {
        label: T.rpmLabel,
        start: 620,
        read(v) {
          const rpm = Math.round((4000 + v * 10) / 50) * 50;
          const portion = (rpm - 4000) / 10000;
          out.textContent = rpm.toLocaleString(numberLocale) + " " + T.rpmUnit;
          hint.textContent = portion > 0.9 ? T.rpmHintHigh : T.rpmHint;
          return (now) => rpmFrame(portion, now);
        },
      },
      lap: {
        label: T.lapLabel,
        start: 300,
        read(v) {
          const ms = Math.round((v - 500) * 2);
          out.textContent = (ms < 0 ? "−" : "+") + (Math.abs(ms) / 1000).toLocaleString(numberLocale, { minimumFractionDigits: 2 }) + " s";
          hint.textContent = Math.abs(ms) < 100 ? T.lapNear : ms < 0 ? T.lapAhead : T.lapBehind;
          return () => lapFrame(ms);
        },
      },
      temp: {
        label: T.tempLabel,
        start: 560,
        read(v) {
          const c = Math.round(30 + v * 0.1);
          out.textContent = c + " °C";
          hint.textContent = T.tempHint;
          return (now) => tempFrame(c, now);
        },
      },
    };
    let frameAt = MODES.rpm.read(Number(range.value));
    // The lights are drawn on one canvas and redrawn whole. Eight styled elements with
    // glows were repainted late, or not at all, by Firefox on phones.
    const BLEED = 28; // room round the lights for the glow, in CSS pixels (same as in site.css)
    let drawn = "";
    const paint = (now) => {
      const f = frameAt(now);
      const width = canvas.clientWidth;
      const key = `${f.count} ${f.colour} ${width}`;
      if (key === drawn || width === 0) return;
      drawn = key;
      const gap = Math.min(18, Math.max(8, innerWidth * 0.016));
      const d = (width - 2 * BLEED - (LEDS - 1) * gap) / LEDS;
      const height = d + 2 * BLEED;
      const scale = Math.min(devicePixelRatio || 1, 3);
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      canvas.style.height = height + "px";
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      for (let i = 0; i < LEDS; i++) {
        const on = i < f.count;
        ctx.beginPath();
        ctx.arc(BLEED + d / 2 + i * (d + gap), height / 2, d / 2, 0, Math.PI * 2);
        ctx.fillStyle = on ? f.colour : "#17171a";
        ctx.shadowColor = on ? f.colour : "transparent";
        ctx.shadowBlur = on ? 26 * scale : 0;
        ctx.fill();
        if (on) {
          ctx.shadowBlur = 10 * scale;
          ctx.fill();
        } else {
          ctx.strokeStyle = "rgba(255, 255, 255, 0.06)";
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }
    };
    const update = () => {
      frameAt = MODES[mode].read(Number(range.value));
      paint(performance.now());
    };
    buttons.forEach((b) =>
      b.addEventListener("click", () => {
        mode = b.dataset.mode;
        buttons.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
        label.textContent = MODES[mode].label;
        range.value = MODES[mode].start;
        update();
      }),
    );
    range.addEventListener("input", update);
    label.textContent = MODES.rpm.label;
    range.value = MODES.rpm.start;
    update();
    let lastLed = 0;
    if (!reduced) {
      animateWhileVisible(demo, (now) => {
        if (now - lastLed >= 50) {
          lastLed = now;
          paint(now);
        }
      });
    }
    addEventListener("resize", () => paint(performance.now()));
  }

  // ---------- session illustration: a marker round the circuit and three traces ----------
  const datalog = el("datalog");
  if (datalog) {
    const trackSvg = el("track-svg");
    const path = el("track-path"), done = el("track-done"), dot = el("track-dot");
    const toggleBtn = el("trace-toggle");
    const lap = window.MAKO_LAP;
    const vals = {};
    datalog.querySelectorAll("[data-val]").forEach((node) => (vals[node.dataset.val] = node));
    const lines = {};
    const traceSvgs = [...datalog.querySelectorAll(".trace svg")];
    const fmtG = (v) => (v >= 0 ? "+" : "−") + Math.abs(v).toLocaleString(numberLocale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " g";
    const fmtTime = (sec) => {
      const m = Math.floor(sec / 60);
      const s = sec - m * 60;
      const whole = Math.floor(s);
      const tenths = Math.floor((s - whole) * 10);
      return `${m}:${String(whole).padStart(2, "0")}.${tenths}`;
    };
    const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

    let k = lap ? 0.65 : 0.62;
    let paused = reduced;
    let lastNow = 0;
    const syncToggle = () => {
      if (!toggleBtn) return;
      toggleBtn.textContent = paused ? (T.play || "Play") : (T.pause || "Pause");
      toggleBtn.setAttribute("aria-pressed", String(paused));
    };

    let place;
    let lapDur;
    let playSpeed = 1;

    if (lap && lap.x?.length) {
      const N = lap.x.length;
      const xs = lap.x.map((v) => v / 10);
      const ys = lap.y.map((v) => v / 10);
      const coords = xs.map((x, i) => `${x.toFixed(1)} ${ys[i].toFixed(1)}`);
      const rpms = lap.rpm.map((v) => v * 10);
      const gears = [...lap.gear].map((ch) => Number(ch));
      const gs = lap.g.map((v) => v / 100);
      const spds = lap.spd;
      lapDur = lap.dur;
      playSpeed = 4;

      const xAt = (i) => ((i / N) * 600).toFixed(1);
      const yRpm = (v) => (64 - clamp((v - 5500) / 8500, 0, 1) * 58).toFixed(1);
      const yGear = (v) => (62 - ((clamp(v, 1, 6) - 1) / 5) * 54).toFixed(1);
      const yG = (v) => (35 - clamp(v / 1.4, -1, 1) * 29).toFixed(1);

      const gearParts = [`M0.0 ${yGear(gears[0])}`];
      for (let i = 1; i < N; i++) {
        if (gears[i] !== gears[i - 1]) {
          gearParts.push(`H${xAt(i)}V${yGear(gears[i])}`);
        }
      }
      gearParts.push("H600.0");

      const pathData = {
        rpm: rpms.map((v, i) => `${i ? "L" : "M"}${((i / (N - 1)) * 600).toFixed(1)} ${yRpm(v)}`).join(""),
        gear: gearParts.join(""),
        g: gs.map((v, i) => `${i ? "L" : "M"}${((i / (N - 1)) * 600).toFixed(1)} ${yG(v)}`).join(""),
      };

      traceSvgs.forEach((svg) => {
        svg.querySelector("path").setAttribute("d", pathData[svg.dataset.ch]);
        lines[svg.dataset.ch] = svg.querySelector("line.trace-cursor") || svg.querySelector("line");
      });

      place = (pos) => {
        k = ((pos % 1) + 1) % 1;
        const fi = k * N;
        const i0 = Math.floor(fi) % N;
        const i1 = (i0 + 1) % N;
        const f = fi - Math.floor(fi);
        const px = xs[i0] + (xs[i1] - xs[i0]) * f;
        const py = ys[i0] + (ys[i1] - ys[i0]) * f;
        dot.setAttribute("cx", px.toFixed(1));
        dot.setAttribute("cy", py.toFixed(1));
        done.setAttribute("d", `M${coords.slice(0, i0 + 1).join("L")}L${px.toFixed(1)} ${py.toFixed(1)}`);
        const cx = (k * 600).toFixed(1);
        Object.values(lines).forEach((line) => {
          line.setAttribute("x1", cx);
          line.setAttribute("x2", cx);
        });
        const rpm = rpms[i0] + (rpms[i1] - rpms[i0]) * f;
        const g = gs[i0] + (gs[i1] - gs[i0]) * f;
        const spd = spds[i0] + (spds[i1] - spds[i0]) * f;
        if (vals.rpm) vals.rpm.textContent = (Math.round(rpm / 50) * 50).toLocaleString(numberLocale) + " " + T.rpmUnit;
        if (vals.gear) vals.gear.textContent = String(gears[i0]);
        if (vals.g) vals.g.textContent = fmtG(g);
        if (vals.speed) vals.speed.textContent = Math.round(spd).toLocaleString(numberLocale) + " km/h";
        if (vals.time) vals.time.textContent = fmtTime(k * lapDur);
      };

      if (trackSvg) {
        const scrubTrack = (e) => {
          const ctm = trackSvg.getScreenCTM?.();
          if (!ctm) return;
          const pt = trackSvg.createSVGPoint();
          pt.x = e.clientX;
          pt.y = e.clientY;
          const local = pt.matrixTransform(ctm.inverse());
          let bestIdx = -1, bestD2 = 28 * 28;
          for (let i = 0; i < N; i++) {
            const dx = local.x - xs[i];
            const dy = local.y - ys[i];
            const d2 = dx * dx + dy * dy;
            if (d2 < bestD2) {
              bestD2 = d2;
              bestIdx = i;
            }
          }
          if (bestIdx >= 0) {
            paused = true;
            lastNow = 0;
            syncToggle();
            place(bestIdx / N);
          }
        };
        let draggingTrack = false;
        trackSvg.addEventListener("pointerdown", (e) => {
          draggingTrack = true;
          trackSvg.setPointerCapture?.(e.pointerId);
          scrubTrack(e);
        });
        trackSvg.addEventListener("pointermove", (e) => {
          if (draggingTrack) scrubTrack(e);
        });
        trackSvg.addEventListener("pointerup", () => (draggingTrack = false));
        trackSvg.addEventListener("pointercancel", () => (draggingTrack = false));
      }
    } else {
      const length = path.getTotalLength();
      const N = 240;
      const series = { rpm: [], gear: [], g: [] };
      lapDur = LOOP;
      let g = 0;
      for (let i = 0; i < N; i++) {
        const s = sample((i / N) * LOOP);
        g += (s.gx - g) * 0.35;
        series.rpm.push((s.rpm - 6000) / 8000);
        series.gear.push((s.gear - 1.5) / 4);
        series.g.push(0.5 + g / 2.4);
      }
      traceSvgs.forEach((svg) => {
        const values = series[svg.dataset.ch];
        const d = values.map((v, i) => `${i ? "L" : "M"}${((i / (N - 1)) * 600).toFixed(1)} ${(64 - v * 58).toFixed(1)}`).join("");
        svg.querySelector("path").setAttribute("d", d);
        lines[svg.dataset.ch] = svg.querySelector("line.trace-cursor") || svg.querySelector("line");
      });
      place = (pos) => {
        k = ((pos % 1) + 1) % 1;
        const p = path.getPointAtLength(k * length);
        dot.setAttribute("cx", p.x.toFixed(1));
        dot.setAttribute("cy", p.y.toFixed(1));
        let d = "";
        for (let i = 0; i <= 60; i++) {
          const q = path.getPointAtLength(((k * i) / 60) * length);
          d += `${i ? "L" : "M"}${q.x.toFixed(1)} ${q.y.toFixed(1)}`;
        }
        done.setAttribute("d", d);
        Object.values(lines).forEach((line) => {
          line.setAttribute("x1", (k * 600).toFixed(1));
          line.setAttribute("x2", (k * 600).toFixed(1));
        });
        const s = sample(k * LOOP);
        if (vals.rpm) vals.rpm.textContent = (Math.round(s.rpm / 50) * 50).toLocaleString(numberLocale) + " " + T.rpmUnit;
        if (vals.gear) vals.gear.textContent = String(s.gear);
        if (vals.g) vals.g.textContent = fmtG(s.gx);
      };
    }

    const scrub = (svg, clientX) => {
      const r = svg.getBoundingClientRect();
      if (!r.width) return;
      place(Math.min(Math.max((clientX - r.left) / r.width, 0), 0.9999));
    };
    traceSvgs.forEach((svg) => {
      let dragging = false;
      svg.addEventListener("pointerdown", (e) => {
        dragging = true;
        paused = true;
        lastNow = 0;
        syncToggle();
        svg.setPointerCapture?.(e.pointerId);
        scrub(svg, e.clientX);
      });
      svg.addEventListener("pointermove", (e) => {
        if (dragging) scrub(svg, e.clientX);
      });
      svg.addEventListener("pointerup", () => (dragging = false));
      svg.addEventListener("pointercancel", () => (dragging = false));
    });
    toggleBtn?.addEventListener("click", () => {
      paused = !paused;
      lastNow = 0;
      syncToggle();
    });
    syncToggle();
    place(k);
    animateWhileVisible(datalog, (now) => {
      if (paused) {
        lastNow = 0;
        return;
      }
      if (!lastNow) lastNow = now;
      const dt = Math.min((now - lastNow) / 1000, 0.1);
      lastNow = now;
      place(k + (dt * playSpeed) / lapDur);
    });
  }

  // ---------- rev bar: how far down the page you are, shown the way the device shows revs ----------
  const rev = [...document.querySelectorAll(".revbar i")];
  if (rev.length) {
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - innerHeight;
      const f = rpmFrame(max > 0 ? scrollY / max : 0, 0);
      const full = max > 0 && scrollY / max > 0.9;
      rev.forEach((seg, i) => {
        seg.classList.toggle("on", full || i < f.count);
        seg.style.setProperty("--c", full ? RED : f.colour);
      });
    };
    addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }

  // ---------- menu: on a phone the links fold behind a button ----------
  const header = document.querySelector(".site-header");
  const toggle = header && header.querySelector(".nav-toggle");
  if (toggle) {
    header.classList.add("has-toggle");
    const setOpen = (open) => {
      header.classList.toggle("open", open);
      toggle.setAttribute("aria-expanded", String(open));
    };
    toggle.addEventListener("click", () => setOpen(!header.classList.contains("open")));
    document.addEventListener("click", (e) => {
      if (!header.contains(e.target)) setOpen(false);
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && header.classList.contains("open")) {
        setOpen(false);
        toggle.focus();
      }
    });
  }

  // ---------- language: remember a choice, and offer the visitor's own language once ----------
  const here = document.documentElement.lang;
  const others = readJson("i18n-suggest");
  let stored = null;
  try {
    stored = localStorage.getItem("lang");
  } catch {}
  document.querySelectorAll(".lang-picker a").forEach((a) =>
    a.addEventListener("click", () => {
      try {
        localStorage.setItem("lang", a.dataset.lang);
      } catch {}
    }),
  );
  document.addEventListener("click", (e) => {
    document.querySelectorAll(".lang-picker[open]").forEach((d) => {
      if (!d.contains(e.target)) d.open = false;
    });
  });
  const wanted = (navigator.languages || [navigator.language || ""]).map((l) => l.slice(0, 2).toLowerCase());
  const offer = wanted.find((l) => l === here || others[l]);
  if (!stored && offer && offer !== here) {
    const bar = document.createElement("div");
    bar.className = "suggest";
    bar.lang = offer;
    const text = document.createElement("span");
    text.textContent = others[offer].text;
    const go = document.createElement("a");
    go.href = others[offer].href;
    go.textContent = others[offer].yes;
    const close = document.createElement("button");
    close.type = "button";
    close.textContent = "×";
    close.setAttribute("aria-label", T.close || "Close");
    const remember = (value) => {
      try {
        localStorage.setItem("lang", value);
      } catch {}
    };
    go.addEventListener("click", () => remember(offer));
    close.addEventListener("click", () => {
      remember(here);
      bar.remove();
    });
    bar.append(text, go, close);
    document.body.append(bar);
  }

  // ---------- Studio screenshot lightbox ----------
  const lightboxLinks = document.querySelectorAll("a[data-lightbox]");
  if (lightboxLinks.length && typeof HTMLDialogElement !== "undefined") {
    let dialog, pic, caption;
    const ensureDialog = () => {
      if (dialog) return;
      dialog = document.createElement("dialog");
      dialog.className = "lightbox";
      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "lightbox-close";
      closeBtn.textContent = "×";
      closeBtn.setAttribute("aria-label", T.close || "Close");
      closeBtn.addEventListener("click", () => dialog.close());
      const fig = document.createElement("figure");
      fig.style.margin = "0";
      pic = document.createElement("img");
      caption = document.createElement("figcaption");
      fig.append(pic, caption);
      dialog.append(closeBtn, fig);
      dialog.addEventListener("click", (e) => {
        if (e.target === dialog) dialog.close();
      });
      document.body.append(dialog);
    };
    lightboxLinks.forEach((a) => {
      a.addEventListener("click", (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        const thumb = a.querySelector("img");
        if (!thumb) return;
        e.preventDefault();
        ensureDialog();
        pic.src = a.href;
        pic.alt = thumb.alt;
        caption.textContent = thumb.alt;
        dialog.showModal();
      });
    });
  }

  // ---------- reveal on scroll ----------
  const targets = document.querySelectorAll(".reveal");
  if (reduced || !("IntersectionObserver" in window)) {
    targets.forEach((t) => t.classList.add("in"));
  } else {
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add("in");
            io.unobserve(e.target);
          }
        }),
      { rootMargin: "0px 0px -8% 0px" },
    );
    targets.forEach((t) => io.observe(t));
  }
})();
