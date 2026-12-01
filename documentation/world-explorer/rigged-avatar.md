# World Explorer character asset handoff

All 126 Game Room catalog selections use the shared Blender rig. Hairstyles, hijabs, outfits, trousers and glasses are switched as separately skinned meshes. Rebuild the asset by running Blender with `--background --factory-startup --python tools/build-campus-character.py -- tmp/campus-character`.

Export a self-contained, in-place GLB with a weighted humanoid mesh, a modeled face, painted materials, and embedded idle, walk, run, and jump clips. Use meters, +Y up, +Z forward, and center the character at its feet. Keep physics translation out of the clips. Export at most 20,000 visible triangles, with 1024 px textures and a compressed GLB below 3 MB. Draco and Meshopt geometry compression are supported.

Place the asset under `public/world-explorer/avatars/` and register it in `components/world-explorer/rigged-avatar-assets.json`. The `shared` key supplies the common GLB. The presentation keys `male`, `female`, and `hijab` can override it. Each entry has these keys.

- `avatarIds` optionally restricts a model to the listed Game Room selections.
- `url` is the public path to the GLB.
- `clips` maps `idle`, `walk`, `run`, and `jump` to exact exported clip names.
- `variants` maps a supported selection field (`hair`, `top`, `bottom`, `glasses`, or `bodyShape`) to variants. Each variant lists the exact GLB node names to show. Use an empty array for a selection without a mesh, such as no glasses.
- `materials` maps `skin`, `hairColor`, `hijabColor`, `topColor`, and `bottomColor` to exported material names to tint. Use neutral base color textures for tinted materials so seams and shading survive recoloring.

Preview each combination in motion before enabling its presentation group. In particular, inspect hair and hijab clipping, feet on the floor, lighting, and the transition into and out of the jump. The finished asset path currently uses its modeled face. Saved photograph projection remains available on the fallback character.

Run `node node_modules/vite-node/vite-node.mjs tools/capture-avatar-catalog.ts` to generate the reference sheets and JSON for the full avatar collection. The JSON includes the source atlas crop and resolved color, hairstyle, clothing, and accessory settings for each ID.
