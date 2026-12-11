# 3D Cake test

Experiment: can a Blender model work in Kitchen Math? Testing page only.

- Model: `models/vanilla-cake.glb`, made by SG in Blender (via BlenderMCP).
  Original export 9.98 MB (three 2048x2048 PNG textures). Compressed to 265 KB with:
  `npx @gltf-transform/cli optimize in.glb out.glb --compress meshopt --texture-compress webp --texture-size 1024`
- Three.js 0.170.0 is kept in `vendor/` (no CDN). Needs iPadOS 16.4+ (import maps).
- The page fits any model in code: scaled to 2 units wide, centred, standing on the plate.
- Decorations (sprinkles, candle, cherry) are made in code and stuck to the cake by raycasting the tap.
- To try a new model: replace `models/vanilla-cake.glb` (same name) and bump `?v=` on MODEL in `js/cake3d.js`.

Tips for the next Blender export: one object, origin at the bottom centre, apply scale (Ctrl+A),
32+ segments with Shade Smooth (Shade Auto Smooth), Merge by Distance before baking,
1024x1024 textures, and use File > Export > glTF with "Compression" on.
