# Targets

Place the compiled MindAR target file here as **`targets.mind`** (referenced by
`js/config.js → CONFIG.assets.targets`).

## Marker order matters

The `targets.mind` file stores your images **in the order you add them** in the
compiler. That order defines each marker's **target index**, which must match the
`index` field in `CONFIG.markers`:

| Order added | index | Face   |
|-------------|-------|--------|
| 1st         | 0     | front  |
| 2nd         | 1     | right  |
| 3rd         | 2     | back   |
| 4th         | 3     | left   |

If you re-order or add images, update `CONFIG.markers` to match.

## How to compile

1. Open the official MindAR Image Target Compiler:
   https://hiukim.github.io/mind-ar-js-doc/tools/compile/
2. Add each face's marker image **in the table order above**.
3. Click **Start** to compile, then **Download** the resulting `targets.mind`.
4. Save it here as `assets/targets/targets.mind`.

## Good marker images

- High feature density (lots of unique corners/edges), matte print, non-repetitive.
- Each face's marker should be **visually distinct** from the others.
- Print all markers at the **same physical width** — the rig offsets in
  `CONFIG.markers` are expressed in "marker-widths", so a consistent size keeps
  the pose-stitching maths correct.
