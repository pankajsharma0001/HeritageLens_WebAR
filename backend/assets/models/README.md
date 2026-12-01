# Models

Drop your Blender export here as **`krishna-mandir.glb`** (path referenced by
`js/config.js → CONFIG.assets.model`).

Export tips (Blender → glTF 2.0):
- Format: **glTF Binary (.glb)** — single self-contained file.
- Enable **Apply Modifiers**, **+Y Up**, and **Compression (Draco)** for a small
  download. (Three.js `GLTFLoader` handles Draco via the bundled decoder; if you
  disable Draco you don't need any extra setup.)
- Keep the model's origin at the **geometric centre** of the temple so it lines
  up with the object-centre pose the markers resolve to. If your pivot is at the
  base instead, correct it via `CONFIG.model.positionOffset`.
- Bake textures / keep material count low for mobile GPUs.
