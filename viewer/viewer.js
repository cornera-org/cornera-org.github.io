// The Mako in 3D on the hardware page. Source of site/assets/viewer.js (npm run build).
//
// The enclosure comes from the CAD assembly (site/assets/model/mako.glb: frame, backplate, glass, LCD,
// keypads and screws). The display, the lights and the connectors are drawn here, in the assembly's
// millimetres: X to the right, Z up, the front at negative Y. The glass front is at Y -5.6; what shows
// through its clear fields is drawn just in front of it.
import {
  ACESFilmicToneMapping,
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Raycaster,
  RingGeometry,
  Scene,
  Shape,
  ExtrudeGeometry,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

const ORANGE = new Color("#ff5a1f");
const USB_DEPTH = 6.4; // mm, from the board to the opening
const CENTRE = [59, 7, 38]; // middle of the enclosure, mm

// Where the camera goes for each part: the point it looks at (mm), the turn about the vertical axis
// (0 is the front, pi the back), the tilt above the horizon and the distance (m).
const VIEWS = {
  home: { at: CENTRE, turn: -0.5, tilt: 0.16, dist: 0.25 },
  display: { at: [59, -5, 41], turn: 0.0, tilt: 0.04, dist: 0.15 },
  lights: { at: [18, -5, 42], turn: -0.55, tilt: 0.08, dist: 0.11 },
  sensor: { at: [11, -5, 20], turn: -0.4, tilt: -0.05, dist: 0.07 },
  keys: { at: [59, -6, 12], turn: 0.3, tilt: -0.22, dist: 0.165 },
  usb: { at: [59, -6, 11], turn: -0.22, tilt: -0.12, dist: 0.075 },
  glass: { at: [59, -5, 38], turn: 0.85, tilt: 0.3, dist: 0.2 },
  connectors: { at: [59, 20, 60], turn: Math.PI - 0.4, tilt: 0.25, dist: 0.165 },
  case: { at: [59, 14, 38], turn: Math.PI + 0.55, tilt: 0.22, dist: 0.22 },
};

export function start(root) {
  const stage = root.querySelector("[data-stage]");
  const resetBtn = root.querySelector("[data-reset]");
  const buttons = [...root.querySelectorAll("[data-part]")];
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

  let renderer;
  try {
    renderer = new WebGLRenderer({ antialias: true, alpha: true });
  } catch {
    return false;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = SRGBColorSpace;
  const canvas = renderer.domElement;
  canvas.setAttribute("aria-hidden", "true");

  const scene = new Scene();
  scene.environment = new PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  const camera = new PerspectiveCamera(32, 1, 0.01, 5);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.enableZoom = false;
  controls.minPolarAngle = 0.5;
  controls.maxPolarAngle = Math.PI - 0.5;

  // ---- materials ----
  const body = new MeshStandardMaterial({ color: "#2a2c30", metalness: 0.8, roughness: 0.42 });
  const paint = new MeshPhysicalMaterial({ color: "#040405", roughness: 0.2, clearcoat: 0.25, clearcoatRoughness: 0.15, envMapIntensity: 0.22 });
  const rubber = new MeshStandardMaterial({ color: "#1a1a1c", roughness: 0.72 });
  const steel = new MeshStandardMaterial({ color: "#9aa0a8", metalness: 1, roughness: 0.3 });
  const dark = new MeshStandardMaterial({ color: "#0a0a0b", roughness: 0.6 });
  const mats = { case: [body.clone()], glass: [paint.clone()], keys: [rubber], connectors: [steel.clone()], usb: [steel.clone()], screws: [steel] };
  const [caseMat] = mats.case, [glassMat] = mats.glass, [connMat] = mats.connectors, [usbMat] = mats.usb;
  glassMat.envMap = scene.environment; // set on the material so that its own envMapIntensity applies

  // ---- the display, drawn like the device draws it ----
  const screen = document.createElement("canvas");
  screen.width = 800;
  screen.height = 480;
  const ctx = screen.getContext("2d");
  const screenTex = new CanvasTexture(screen);
  screenTex.colorSpace = SRGBColorSpace;
  screenTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const sim = window.makosim;
  const fmt = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}.${String(Math.floor(ms % 1000)).padStart(3, "0")}`;
  function drawScreen(now, highlight) {
    const s = sim ? sim.sample(now / 1000) : { gear: 4, gx: 0, gy: 0 };
    const cond = '700 {}px "Open Sans Condensed", "Arial Narrow", sans-serif';
    const cap = '700 16px "Open Sans", sans-serif';
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, 800, 480);
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, 800, 36);
    ctx.fillRect(628, 36, 2, 444);
    ctx.fillRect(0, 246, 800, 2);
    ctx.fillRect(0, 352, 628, 2);
    ctx.fillRect(313, 354, 2, 126);
    ctx.fillStyle = "#0b7f35";
    ctx.fillRect(0, 248, 628, 104);
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.roundRect(365, 15, 22, 7, 3.5);
    for (const x of [396, 412, 428]) ctx.roundRect(x, 15, 7, 7, 3.5);
    ctx.fill();
    ctx.font = '700 20px "Open Sans", sans-serif';
    ctx.textAlign = "left";
    ctx.fillText("14:32:08", 16, 25);
    ctx.font = cap;
    ctx.fillText("DELTA", 20, 294);
    ctx.font = '400 20px "Open Sans", sans-serif';
    ctx.fillText("vs best lap", 20, 322);
    ctx.font = cond.replace("{}", 88);
    ctx.textAlign = "right";
    const delta = -0.24 + 0.17 * Math.sin(now / 5200);
    ctx.fillText((delta < 0 ? "−" : "+") + Math.abs(delta).toFixed(2), 608, 332);
    ctx.fillStyle = "#000";
    ctx.textAlign = "left";
    ctx.font = cap;
    ctx.fillText("LAP TIME", 20, 64);
    ctx.fillText("GEAR", 646, 64);
    ctx.fillText("BEST", 20, 378);
    ctx.fillText("LAPS", 334, 378);
    ctx.fillText("G", 646, 274);
    ctx.font = cond.replace("{}", 156);
    ctx.fillText(fmt((62418 + now) % 102386), 16, 214);
    ctx.font = cond.replace("{}", 50);
    ctx.fillText("1:42.386", 19, 430);
    ctx.fillText(String(6 + Math.floor((62418 + now) / 102386)), 333, 430);
    ctx.font = cond.replace("{}", 170);
    ctx.textAlign = "center";
    ctx.fillText(String(s.gear), 714, 214);
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#000";
    for (const [r, w] of [[71, 2], [47, 1], [24, 1]]) {
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.arc(715, 353, r, 0, 7);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(644, 353);
    ctx.lineTo(786, 353);
    ctx.moveTo(715, 282);
    ctx.lineTo(715, 424);
    ctx.stroke();
    ctx.fillStyle = "#d0021b";
    ctx.beginPath();
    ctx.arc(715 + s.gy * 47, 353 + s.gx * 47, 8, 0, 7);
    ctx.fill();
    // Bezel-rising softkey tabs, drawn after dividers so B3 breaks x = 628.
    ctx.save();
    ctx.fillStyle = "#fff";
    for (const x of [0, 129, 571, 700]) {
      ctx.beginPath();
      ctx.roundRect(x - 2, 440, 104, 48, 10);
      ctx.fill();
    }
    ctx.fillStyle = "#000";
    for (const x of [0, 129, 571, 700]) {
      ctx.beginPath();
      ctx.roundRect(x, 442, 100, 46, 8);
      ctx.fill();
    }
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(25, 455);
    ctx.lineTo(19, 461);
    ctx.lineTo(25, 467);
    ctx.moveTo(201, 455);
    ctx.lineTo(207, 461);
    ctx.lineTo(201, 467);
    ctx.stroke();
    // Gear icon for MENU at (590, 461)
    ctx.save();
    ctx.translate(590, 461);
    ctx.lineCap = "butt";
    ctx.lineWidth = 3;
    ctx.setLineDash([2.4, 1.68]);
    ctx.beginPath();
    ctx.arc(0, 0, 5.2, 0, 7);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(0, 0, 3.8, 0, 7);
    ctx.fill();
    ctx.fillStyle = "#000";
    ctx.beginPath();
    ctx.arc(0, 0, 1.7, 0, 7);
    ctx.fill();
    ctx.restore();
    // Flag icon for SESS
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(724, 468);
    ctx.lineTo(724, 454);
    ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.moveTo(724, 454);
    ctx.lineTo(734, 454);
    ctx.lineTo(731.5, 458);
    ctx.lineTo(734, 462);
    ctx.lineTo(724, 462);
    ctx.closePath();
    ctx.fill();
    ctx.font = '700 16px "Open Sans", sans-serif';
    ctx.textAlign = "left";
    ctx.fillText("PREV", 32, 467);
    ctx.fillText("NEXT", 150, 467);
    ctx.fillText("MENU", 603, 467);
    ctx.fillText("SESS", 739, 467);
    ctx.restore();
    if (highlight > 0) {
      ctx.strokeStyle = `rgba(255,90,31,${highlight})`;
      ctx.lineWidth = 14;
      ctx.strokeRect(7, 7, 786, 466);
    }
    screenTex.needsUpdate = true;
  }

  // ---- parts drawn here, in assembly millimetres ----
  const extras = new Group();
  const part = (mesh, name) => {
    mesh.userData.part = name;
    extras.add(mesh);
    return mesh;
  };
  const facingFront = (mesh, x, y, z) => {
    mesh.rotation.x = Math.PI / 2; // a plane in XY turned to stand in XZ, facing the front
    mesh.position.set(x, y, z);
    return mesh;
  };
  part(facingFront(new Mesh(new PlaneGeometry(87, 52.5), new MeshBasicMaterial({ map: screenTex, toneMapped: false })), 59, -5.63, 41.75), "display");
  const leds = [];
  for (let i = 0; i < 8; i++) {
    const led = new Mesh(new CircleGeometry(1.875, 28), new MeshBasicMaterial({ color: "#16161a", toneMapped: false }));
    leds.push(part(facingFront(led, 8, -5.63, 25 + i * 5), "lights"));
  }
  const sensorMat = new MeshStandardMaterial({ color: "#101014", roughness: 0.2, emissive: ORANGE, emissiveIntensity: 0 });
  part(facingFront(new Mesh(new CircleGeometry(1.6, 28), sensorMat), 8, -5.63, 18.4), "sensor");
  const sensorRing = part(facingFront(new Mesh(new RingGeometry(2.3, 2.9, 40), new MeshBasicMaterial({ color: ORANGE, transparent: true, opacity: 0, toneMapped: false })), 8, -5.66, 18.4), "sensor");

  // USB-C: a steel shell open at the front, with the tongue and its contacts inside.
  const capsule = (half, r) => {
    const shape = new Shape();
    shape.absellipse(-half, 0, r, r, Math.PI / 2, (Math.PI * 3) / 2);
    shape.absellipse(half, 0, r, r, -Math.PI / 2, Math.PI / 2);
    return shape;
  };
  // The opening in the frame is 8.64 x 3.16 mm, centred at x 59, z 7.93. The shell sits just inside it.
  const usbRing = capsule(2.72, 1.55); // 8.54 x 3.1 outside
  usbRing.holes.push(capsule(2.72, 1.25));
  const usb = new Group();
  usb.rotation.x = Math.PI / 2; // the extrusion runs towards the front
  usb.position.set(59, 0.6, 7.93);
  usb.add(new Mesh(new ExtrudeGeometry(usbRing, { depth: USB_DEPTH, bevelEnabled: false, curveSegments: 16 }), usbMat));
  const usbBack = new Mesh(new ExtrudeGeometry(capsule(2.72, 1.25), { depth: 0.2, bevelEnabled: false }), dark);
  usbBack.position.z = 1;
  const tongue = new Mesh(new BoxGeometry(6.7, 0.7, 4.4), new MeshStandardMaterial({ color: "#26262a", roughness: 0.5 }));
  tongue.position.z = USB_DEPTH - 0.8 - 2.2;
  const gold = new MeshStandardMaterial({ color: "#d2a94e", metalness: 1, roughness: 0.35 });
  for (const side of [-1, 1]) {
    const pads = new Mesh(new BoxGeometry(5.8, 0.05, 3.2), gold);
    pads.position.set(0, side * 0.37, USB_DEPTH - 0.8 - 1.8);
    usb.add(pads);
  }
  usb.add(usbBack, tongue);
  usb.traverse((o) => (o.userData.part = "usb"));
  extras.add(usb);

  // The two circular connectors on the back.
  for (const x of [32.5, 85.5]) {
    const barrel = new Mesh(new CylinderGeometry(7.6, 7.6, 6.2, 48), connMat);
    barrel.position.set(x, 18.1, 63);
    part(barrel, "connectors");
    const face = new Mesh(new CylinderGeometry(5.6, 5.6, 0.4, 40), dark);
    face.position.set(x, 21.25, 63);
    part(face, "connectors");
    for (let k = 0; k < 4; k++) {
      const pin = new Mesh(new CylinderGeometry(0.55, 0.55, 0.5, 12), steel);
      pin.position.set(x + 2.4 * Math.cos((k * Math.PI) / 2 + 0.78), 21.4, 63 + 2.4 * Math.sin((k * Math.PI) / 2 + 0.78));
      part(pin, "connectors");
    }
  }

  // ---- the CAD model ----
  const pivot = new Group();
  scene.add(pivot);
  const partOf = (object) => {
    for (let o = object; o; o = o.parent) {
      if (o.userData.part) return o.userData.part;
      const n = o.name || "";
      if (/^(Frame|Backplate)/.test(n)) return "case";
      if (/^Glass/.test(n)) return "glass";
      if (/^Keypad/.test(n)) return "keys";
      if (/^(Body|M3x14)/.test(n)) return "case";
      if (/^LCD/.test(n)) return "display";
    }
    return null;
  };
  const pickable = [];
  new GLTFLoader().load(root.dataset.model, (gltf) => {
    const model = gltf.scene;
    model.traverse((o) => {
      if (!o.isMesh) return;
      const name = partOf(o);
      const wasClear = o.material.transparent && o.material.opacity < 0.1;
      const screw = /^(Body|M3x14)/.test(o.name) || /^(Body|M3x14)/.test(o.parent?.name || "");
      if (name === "glass") o.material = glassMat;
      else if (name === "keys") o.material = rubber;
      else if (name === "display") o.material = dark;
      else o.material = screw ? steel : caseMat;
      // The clear fields of the glass are left out: what shows through them is drawn just behind.
      if (wasClear) o.visible = false;
      else pickable.push(o);
    });
    // The assembly node carries the millimetre scale and the Z-up turn. The loader renames it, because
    // the scene has the same name, so it is found through one of its parts.
    const cad = model.getObjectByName("Frame1")?.parent || model.children[0];
    cad.add(extras); // same millimetre frame as the CAD parts
    extras.traverse((o) => o.isMesh && pickable.push(o));
    // Put the middle of the enclosure at the origin: (x, y, z) mm is (x, z, -y) m in the scene.
    model.position.set(-CENTRE[0] / 1000, -CENTRE[2] / 1000, CENTRE[1] / 1000);
    pivot.add(model);
    stage.append(canvas);
    root.classList.add("ready");
    resize();
    go("home", true);
    const linked = location.hash.slice(1); // hardware.html#usb opens on that part
    if (VIEWS[linked] && linked !== "home") select(linked);
    visible && loop(performance.now());
  });

  // ---- camera moves ----
  const toScene = ([x, y, z]) => new Vector3((x - CENTRE[0]) / 1000, (z - CENTRE[2]) / 1000, -(y - CENTRE[1]) / 1000);
  const pose = (name) => {
    const v = VIEWS[name];
    const at = toScene(v.at);
    const fit = Math.max(1, 1.15 / camera.aspect); // step back on narrow screens
    const d = v.dist * fit;
    return {
      at,
      eye: new Vector3(at.x + d * Math.sin(v.turn) * Math.cos(v.tilt), at.y + d * Math.sin(v.tilt), at.z + d * Math.cos(v.turn) * Math.cos(v.tilt)),
    };
  };
  let move = null;
  let selected = null;
  let moved = false;
  let idle = !reduced;
  const syncReset = () => {
    if (resetBtn) resetBtn.hidden = !(selected || moved);
  };
  function go(name, instant) {
    const to = pose(name);
    if (instant || reduced) {
      camera.position.copy(to.eye);
      controls.target.copy(to.at);
      controls.update();
      return;
    }
    // Turn about the model rather than cut through it: interpolate angle and distance around the target.
    const fromOff = camera.position.clone().sub(controls.target);
    const toOff = to.eye.clone().sub(to.at);
    const a0 = Math.atan2(fromOff.x, fromOff.z), a1raw = Math.atan2(toOff.x, toOff.z);
    let da = a1raw - a0;
    da = ((da + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
    move = {
      t0: performance.now(),
      ms: 900 + 500 * Math.abs(da),
      at0: controls.target.clone(),
      at1: to.at,
      a0,
      da,
      r0: Math.hypot(fromOff.x, fromOff.z),
      r1: Math.hypot(toOff.x, toOff.z),
      y0: fromOff.y,
      y1: toOff.y,
    };
  }
  function select(name) {
    selected = selected === name ? null : name;
    idle = false;
    buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.part === selected)));
    syncReset();
    go(selected || "home");
  }
  resetBtn?.addEventListener("click", () => {
    selected = null;
    moved = false;
    idle = !reduced;
    buttons.forEach((b) => b.setAttribute("aria-pressed", "false"));
    syncReset();
    go("home");
  });
  // On a phone the list sits below the model, so bring the model back into view after a pick.
  const showStage = () => {
    const r = stage.getBoundingClientRect();
    if (r.top < 60 || r.bottom > innerHeight) stage.scrollIntoView({ block: "start" });
  };
  buttons.forEach((b) =>
    b.addEventListener("click", () => {
      select(b.dataset.part);
      showStage();
    }),
  );

  // ---- pointing at the model ----
  const ray = new Raycaster();
  const pointer = new Vector2();
  let hovered = null;
  let down = null;
  const pick = (e) => {
    const r = canvas.getBoundingClientRect();
    pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(pointer, camera);
    const hit = ray.intersectObjects(pickable, false)[0];
    return hit ? partOf(hit.object) : null;
  };
  canvas.addEventListener("pointermove", (e) => {
    if (down) return;
    hovered = pick(e);
    canvas.style.cursor = hovered ? "pointer" : "grab";
    buttons.forEach((b) => b.classList.toggle("hover", b.dataset.part === hovered));
  });
  canvas.addEventListener("pointerleave", () => {
    hovered = null;
    buttons.forEach((b) => b.classList.remove("hover"));
  });
  canvas.addEventListener("pointerdown", (e) => {
    down = [e.clientX, e.clientY];
    idle = false;
    move = null;
  });
  canvas.addEventListener("pointerup", (e) => {
    const still = down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 6;
    down = null;
    if (!still) {
      moved = true;
      syncReset();
      return;
    }
    const name = pick(e);
    if (name) select(name);
  });
  buttons.forEach((b) => {
    b.addEventListener("pointerenter", () => (hovered = b.dataset.part));
    b.addEventListener("pointerleave", () => (hovered = null));
  });

  // ---- frame loop ----
  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(() => {
    resize();
    if (!move && !down) go(selected || "home", true);
  }).observe(stage);

  let visible = false;
  let running = false;
  let lastScreen = 0;
  const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
  function loop(now) {
    if (!visible || document.hidden || !root.classList.contains("ready")) {
      running = false;
      return;
    }
    running = true;
    requestAnimationFrame(loop);

    if (move) {
      const k = Math.min(1, (now - move.t0) / move.ms);
      const e = ease(k);
      const a = move.a0 + move.da * e;
      const r = move.r0 + (move.r1 - move.r0) * e;
      controls.target.lerpVectors(move.at0, move.at1, e);
      camera.position.set(controls.target.x + r * Math.sin(a), controls.target.y + move.y0 + (move.y1 - move.y0) * e, controls.target.z + r * Math.cos(a));
      if (k === 1) move = null;
    }
    controls.autoRotate = idle && !move;
    controls.autoRotateSpeed = 0.9;
    controls.update();

    // What is lit up: the selected part steadily, the one under the pointer more faintly.
    const pulse = 0.5 + 0.5 * Math.sin(now / 260);
    const glow = (name) => (selected === name ? 0.35 + 0.4 * pulse : hovered === name ? 0.3 : 0);
    caseMat.emissive.copy(ORANGE);
    caseMat.emissiveIntensity = glow("case") * 0.2;
    glassMat.emissive.copy(ORANGE);
    glassMat.emissiveIntensity = glow("glass") * 0.22;
    rubber.emissive.copy(ORANGE);
    rubber.emissiveIntensity = glow("keys") * 0.9;
    connMat.emissive.copy(ORANGE);
    connMat.emissiveIntensity = glow("connectors") * 0.9;
    usbMat.emissive.copy(ORANGE);
    usbMat.emissiveIntensity = glow("usb") * 1.2;
    sensorMat.emissiveIntensity = glow("sensor") * 2;
    sensorRing.material.opacity = glow("sensor");

    const frame = sim && !glow("lights") ? sim.rpmFrame((sim.sample(now / 1000).rpm - 4000) / 10000, now) : { count: 8, colour: "#ff5a1f" };
    leds.forEach((led, i) => led.material.color.set(i < frame.count ? frame.colour : "#16161a"));
    if (glow("lights")) leds.forEach((led, i) => led.material.color.set(Math.floor(now / 90) % 8 >= i ? "#ff5a1f" : "#3a1608"));

    if (now - lastScreen > (reduced ? 1e9 : 66) || lastScreen === 0) {
      lastScreen = now;
      drawScreen(reduced ? 0 : now, glow("display"));
    }
    renderer.render(scene, camera);
  }
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible && !running) loop(performance.now());
  }).observe(root);
  document.addEventListener("visibilitychange", () => !document.hidden && visible && !running && loop(performance.now()));
  document.fonts?.ready.then(() => (lastScreen = 0));
  return true;
}

const root = document.getElementById("viewer3d");
if (root) start(root);
