# cornera-org.github.io

The Cornera website, served by GitHub Pages at <https://cornera-org.github.io/>.
It presents the MT-4 lap timer and datalogger.

Plain HTML, CSS and JavaScript: there is no build step. Open `index.html` in a
browser, or run `python3 -m http.server` in this folder.

## Layout

- `index.html`: the page, including the drawing of the MT-4 front (an inline
  SVG in millimetres, taken from the enclosure drawings).
- `assets/css/site.css`, `assets/js/site.js`: styles, the simulated lap on the
  hero device, and the LED bar demo. The LED rules match the device's logger.
- `assets/img/screens/`: captures of the real interface, 800 × 480.
- `assets/img/og.png`: the link preview image, 1200 × 630.
- `assets/fonts/`: Montserrat and Open Sans, subset to Latin.

## Updating the screen captures

In the `mt4-gui` repository:

```sh
make test
build/host/ui_test <existing-output-directory>
```

That writes one raw 800 × 480 BGRA file per screen. Convert the ones you need
to PNG and replace the files in `assets/img/screens/`.

## Keeping it honest

The MT-4 is in development. The "Status" section lists what runs today and what
does not. Update it, and the specifications, when the product changes.

## Fonts

Montserrat and Open Sans are licensed under the SIL Open Font License 1.1.
