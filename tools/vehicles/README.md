# Vehicle drawings

The three drawings on the home page are traced from photographs on Wikimedia Commons.

| Drawing | Photograph | Author | Licence |
|---|---|---|---|
| `moto.svg` | [Moscow, Aprilia RSV4, June 2025 01.jpg](https://commons.wikimedia.org/wiki/File:Moscow,_Aprilia_RSV4,_June_2025_01.jpg) | Retired electrician | CC0 |
| `car.svg` | [2018 Nissan GT-R Premium in Super Silver, Front Right, 10-11-2022.jpg](https://commons.wikimedia.org/wiki/File:2018_Nissan_GT-R_Premium_in_Super_Silver,_Front_Right,_10-11-2022.jpg) | Elise240SX | CC BY-SA 4.0 |
| `kart.svg` | [Old Junior engine.jpg](https://commons.wikimedia.org/wiki/File:Old_Junior_engine.jpg) | Tvhillsdon | Public domain |

The car drawing is a derivative of a CC BY-SA 4.0 photograph, so `cutouts/car.png` and
`site/assets/img/vehicles/car.svg` are under CC BY-SA 4.0 too. The page credits each photograph
under its drawing; keep those credits.

## Making them again

1. `cut.py <photo> <cutouts/name.png>` removes the background. It needs `rembg`
   (`pip install "rembg[cpu]"`), which downloads a model of about 170 MB the first time.
   The cut-outs are committed, so this step is only for a new photograph.
2. `python3 tools/vehicles/trace.py` traces the cut-outs into `site/assets/img/vehicles/*.svg`.
   It needs Pillow, NumPy and `potrace`.
3. The numbered pins are in `site/_partials/veh*.html`, in the drawing's own coordinates
   (900 units wide). Move them there if a drawing changes.
