// The Mako in 3D on the hardware page. Source of site/assets/viewer.js (npm run build).
//
// The enclosure comes from the CAD assembly (site/assets/model/mako.glb: frame, backplate, glass, LCD,
// keypads, screws and rear connectors). The display (the recorded demo, with its lights) and the USB-C socket are drawn here, in
// the assembly's millimetres: X to the right, Z up, the front at negative Y. The glass front is at Y -5.6; what shows
// through its clear fields is drawn just in front of it.
import {
  ACESFilmicToneMapping,
  BoxGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Group,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  OrthographicCamera,
  Path,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Raycaster,
  RingGeometry,
  Scene,
  Shape,
  ShapeGeometry,
  ExtrudeGeometry,
  SRGBColorSpace,
  TextureLoader,
  Vector2,
  Vector3,
  VideoTexture,
  WebGLRenderer,
  WebGLRenderTarget,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

const ORANGE = new Color("#ff5a1f");
const USB_DEPTH = 6.4; // mm, from the board to the opening
const BACK_DISC = 13; // mm, depth of the discs behind the rear connectors
const CENTRE = [59, 7, 36]; // middle of the enclosure, mm

// Where the camera goes for each part: the point it looks at (mm), the turn about the vertical axis
// (0 is the front, pi the back), the tilt above the horizon and the distance (m).
const VIEWS = {
  home: { at: CENTRE, turn: -0.5, tilt: 0.16, dist: 0.25 },
  display: { at: [59, -5, 41], turn: 0.0, tilt: 0.04, dist: 0.15 },
  lights: { at: [18, -5, 42], turn: -0.55, tilt: 0.08, dist: 0.11 },
  sensor: { at: [11, -5, 17], turn: -0.4, tilt: -0.05, dist: 0.07 },
  keys: { at: [59, -6, 9], turn: 0.3, tilt: -0.22, dist: 0.165 },
  usb: { at: [59, -6, 8], turn: -0.22, tilt: -0.12, dist: 0.075 },
  glass: { at: [59, -5, 40], turn: 0.85, tilt: 0.3, dist: 0.2 },
  connectors: { at: [59, 20, 52], turn: Math.PI - 0.4, tilt: 0.25, dist: 0.2 },
  case: { at: [59, 14, 36], turn: Math.PI + 0.55, tilt: 0.22, dist: 0.23 },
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
  const rear = new DirectionalLight("#fff", 1.6); // the room is dark behind the Mako
  rear.position.set(-0.5, 0.7, -1);
  scene.add(rear);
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
  // The floor of the engraved logo: the same part, with the duller finish the cutter leaves.
  const engraved = new MeshStandardMaterial({ color: "#5b5f66", metalness: 0.6, roughness: 0.6 });
  const rubber = new MeshStandardMaterial({ color: "#1a1a1c", roughness: 0.72 });
  const steel = new MeshStandardMaterial({ color: "#9aa0a8", metalness: 1, roughness: 0.3 });
  const dark = new MeshStandardMaterial({ color: "#0a0a0b", roughness: 0.6 });
  const mats = { case: [body.clone()], glass: [paint.clone()], keys: [rubber], connectors: [steel.clone()], usb: [steel.clone()], screws: [steel] };
  const [caseMat] = mats.case, [glassMat] = mats.glass, [connMat] = mats.connectors, [usbMat] = mats.usb;
  glassMat.envMap = scene.environment; // set on the material so that its own envMapIntensity applies

  // ---- the display: the recorded demo of the device, or its first picture until the video plays ----
  const sharp = (texture) => {
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return texture;
  };
  const screenMat = new MeshBasicMaterial({ color: "#000", toneMapped: false });
  new TextureLoader().load(root.dataset.poster, (poster) => {
    if (live) return;
    screenMat.map = sharp(poster);
    screenMat.color.set("#fff");
    screenMat.needsUpdate = true;
  });
  const video = document.createElement("video");
  video.defaultMuted = true;
  video.muted = true;
  video.loop = true;
  video.playsInline = true;
  video.preload = "none";
  video.src = root.dataset.video;
  video.tabIndex = -1;
  video.setAttribute("aria-hidden", "true");
  // Firefox for Android gives the pictures of a video either to the page or to WebGL: shown, even tiny, it is black on
  // the model. It cannot draw them on a 2D canvas at all (Mozilla bug 1526207), so they go straight to a texture.
  video.hidden = true;
  video.style.display = "none";
  stage.append(video);
  const play = () => {
    if (!reduced && video.paused) video.play().catch(() => {}); // The first picture stays if it may not.
  };
  // A browser that holds the video back, to save power for example, allows it after a touch.
  root.addEventListener("click", play);
  const videoTex = sharp(new VideoTexture(video));
  videoTex.generateMipmaps = true; // small text stays clean on the tilted screen
  videoTex.minFilter = LinearMipmapLinearFilter;
  // The demo never has a black picture: one means that the browser does not hand out the video yet.
  const probe = new WebGLRenderTarget(10, 6, { depthBuffer: false });
  const probeScene = new Scene();
  const probeQuad = new Mesh(new PlaneGeometry(2, 2), new MeshBasicMaterial({ map: videoTex, toneMapped: false }));
  probeScene.add(probeQuad);
  const probeCamera = new OrthographicCamera(-1, 1, 1, -1, -1, 1);
  const pixels = new Uint8Array(10 * 6 * 4);
  let live = false; // pictures of the video arrive
  let shown = -1;
  function showVideo() {
    if (video.readyState < 2 || video.currentTime === shown) return;
    shown = video.currentTime;
    videoTex.needsUpdate = true; // WebKit does not always announce the pictures of a hidden video
    if (live) return;
    renderer.setRenderTarget(probe);
    renderer.render(probeScene, probeCamera);
    renderer.readRenderTargetPixels(probe, 0, 0, 10, 6, pixels);
    renderer.setRenderTarget(null);
    live = pixels.some((value, i) => i % 4 !== 3 && value > 60);
    if (!live) return;
    screenMat.map = videoTex;
    screenMat.color.set("#fff");
    screenMat.needsUpdate = true;
    probe.dispose();
    probeQuad.geometry.dispose();
    probeQuad.material.dispose();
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
  part(facingFront(new Mesh(new PlaneGeometry(87, 52.5), screenMat), 59, -5.63, 41.75), "display");
  const edge = new Shape([[-43.5, -26.25], [43.5, -26.25], [43.5, 26.25], [-43.5, 26.25]].map(([x, y]) => new Vector2(x, y)));
  edge.holes.push(new Path([[-42, -24.7], [-42, 24.7], [42, 24.7], [42, -24.7]].map(([x, y]) => new Vector2(x, y))));
  const edgeMat = new MeshBasicMaterial({ color: ORANGE, transparent: true, opacity: 0, toneMapped: false });
  part(facingFront(new Mesh(new ShapeGeometry(edge), edgeMat), 59, -5.66, 41.75), "display"); // lights up with the display
  const leds = [];
  for (let i = 0; i < 8; i++) {
    const led = new Mesh(new CircleGeometry(1.875, 28), new MeshBasicMaterial({ color: "#16161a", toneMapped: false }));
    leds.push(part(facingFront(led, 8, -5.63, 25 + i * 5), "lights"));
  }
  const sensorMat = new MeshStandardMaterial({ color: "#101014", roughness: 0.2, emissive: ORANGE, emissiveIntensity: 0 });
  part(facingFront(new Mesh(new CircleGeometry(1.6, 28), sensorMat), 8, -5.63, 15.5), "sensor");
  const sensorRing = part(facingFront(new Mesh(new RingGeometry(2.3, 2.9, 40), new MeshBasicMaterial({ color: ORANGE, transparent: true, opacity: 0, toneMapped: false })), 8, -5.66, 15.5), "sensor");

  // USB-C: a steel shell open at the front, with the tongue and its contacts inside.
  const capsule = (half, r) => {
    const shape = new Shape();
    shape.absellipse(-half, 0, r, r, Math.PI / 2, (Math.PI * 3) / 2);
    shape.absellipse(half, 0, r, r, -Math.PI / 2, Math.PI / 2);
    return shape;
  };
  // The opening in the frame is 8.64 x 3.16 mm, centred at x 59, z 5.3. The shell sits just inside it.
  const usbRing = capsule(2.72, 1.55); // 8.54 x 3.1 outside
  usbRing.holes.push(capsule(2.72, 1.25));
  const usb = new Group();
  usb.rotation.x = Math.PI / 2; // the extrusion runs towards the front
  usb.position.set(59, 0.6, 5.3);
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

  // The inside of the enclosure is empty, so a dark disc closes each rear connector from behind.
  for (const x of [32.5, 85.5]) {
    const back = new Mesh(new CylinderGeometry(7.4, 7.4, 0.4, 40), dark);
    back.position.set(x, BACK_DISC, 63);
    part(back, "connectors");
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
      if (/^(JUSB|t4041)/.test(n)) return "connectors";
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
      const logo = /^Engraved/.test(o.material.name);
      const screw = /^(Body|M3x14)/.test(o.name) || /^(Body|M3x14)/.test(o.parent?.name || "");
      if (name === "glass") o.material = glassMat;
      else if (name === "keys") o.material = rubber;
      else if (name === "display") o.material = dark;
      else if (name === "connectors") o.material = connMat;
      else o.material = screw ? steel : logo ? engraved : caseMat;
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
  const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
  function loop(now) {
    if (!visible || document.hidden || !root.classList.contains("ready")) {
      running = false;
      video.pause();
      return;
    }
    if (!running) play();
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
    engraved.emissive.copy(ORANGE);
    engraved.emissiveIntensity = caseMat.emissiveIntensity;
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

    const lights = window.makodemo.at(live ? video.currentTime : 0);
    leds.forEach((led, i) => led.material.color.set(i < lights.count ? lights.colour : "#16161a"));
    if (glow("lights")) leds.forEach((led, i) => led.material.color.set(Math.floor(now / 90) % 8 >= i ? "#ff5a1f" : "#3a1608"));

    showVideo();
    edgeMat.opacity = glow("display");
    renderer.render(scene, camera);
  }
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible && !running) loop(performance.now());
  }).observe(root);
  document.addEventListener("visibilitychange", () => !document.hidden && visible && !running && loop(performance.now()));
  return true;
}

const root = document.getElementById("viewer3d");
if (root) start(root);
