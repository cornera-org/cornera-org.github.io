# cornera-org.github.io

The Cornera website, served by GitHub Pages at <https://cornera.net/> (custom domain set in the repository's Pages settings).
It presents the Mako lap timer and datalogger, in English, French, German,
Italian and Spanish.

## Build and preview

```sh
python3 tools/build.py            # writes _site/
python3 -m http.server -d _site   # http://localhost:8000
```

The build needs Python 3 and nothing else. `.github/workflows/pages.yml` runs
it on every push to `main` and publishes `_site/`.

## Layout

- `site/*.html`: the pages (home, hardware, sensors, live video, live track map, studio, technology, progress, 404, and `share.html`,
  written to `/s/`: where a link to a shared session opens the app). They
  hold no text, only `{{keys}}`.
- `site/_partials/`: the shared head, header, footer, call to action and the
  drawings of the Mako front (inline SVG in millimetres, from the enclosure
  drawings).
- `i18n/<lang>.json`: the text. `en.json` is the reference.
- `site/assets/site.css`, `site/assets/site.js`, `site/assets/lap-data.js`: styles, the demo on
  the hero device, the LED bar demo and the session section (driven by anonymous real lap data from
  Le Mans Bugatti in `lap-data.js`). The LED rules match the device's logger.
- `site/assets/video/demo.mp4`, `site/assets/demo-lights.js`: the demo of the Mako on the home page and on
  the 3D model of the hardware page, and the lights that go with it.
- `site/assets/live.js`: the live video page: a drawn onboard picture from the same lap data, with the overlay
  as HTML on top.
- `site/assets/img/screens/`: captures of the real interface, 800 × 480.
- `tools/build.py`: writes English at the root and each other language under
  `/<lang>/`, with the language menu, `hreflang` links and `sitemap.xml`. Its
  docstring lists the placeholders.

## Changing text

Edit `i18n/en.json`, then the same key in every other language. The build
stops if a language lacks a key, holds one English lacks, or if a key is not
used by any page.

To add a language, add `i18n/<code>.json` and the code to `LANGUAGES` in
`tools/build.py`.

## Updating the screen captures

In the `mako-gui` repository:

```sh
make test
build/host/ui_test <existing-output-directory>
```

That writes one raw 800 × 480 BGRA file per screen. Convert the ones you need
to PNG and replace the files in `site/assets/img/screens/`. The screens stay
in English in every language, as on the device.

## Updating the demo video

In the `mako-gui` repository, `tools/demo-video/record.sh <folder of this repository>` records the demo of the
Mako from its real logger and screen program and writes the video, its first picture and the lights. It takes
about two minutes. The track comes from OpenStreetMap: keep the credit near the video and the 3D model.

## Updating the Cornera Studio captures

In the `studio` repository, `just web <empty folder>` serves the interface at
<http://127.0.0.1:1421>. Add the example session, open it, and capture the
Overview (with Satellite on), Compare, Corners and Chassis worksheets in a
1440 × 900 window at double density. Save them as WebP in
`site/assets/img/studio/`: `overview.webp` 1920 wide, the others 1600 wide.

## Keeping it honest

The Mako is in development. The progress page lists what runs today and what
does not. Update it, and the specifications, when the product changes.

## Fonts

Montserrat and Open Sans are licensed under the SIL Open Font License 1.1.

## The 3D model on the hardware page

`site/assets/viewer.js` is built from `viewer/viewer.js` (three.js, bundled with esbuild). After changing
the source:

```sh
cd viewer
npm install
npm run build
```

Both the source and the built file are committed, so the site build itself needs only Python.

`site/assets/model/mako.glb` is the enclosure assembly exported from SolidCraft as GLB (millimetres, Z up,
front at negative Y). The viewer finds the parts by name: `Frame`, `Backplate`, `Glass`, `LCD`, `Keypad`,
the screws and the rear connectors (`JUSB1`, `JUSB2`). The screen, the lights, the light sensor and the
USB-C socket are not in the CAD file; `viewer.js` draws them (the demo video on the screen) at their positions in the assembly. The camera view for each
part is in the `VIEWS` table at the top of that file.

Keep the video of the model hidden with `display: none` and off 2D canvases, or the screen stays black or still in
Firefox for Android. Test changes there: the desktop browsers do not show the problem.

Without WebGL the page shows the flat drawing instead.
