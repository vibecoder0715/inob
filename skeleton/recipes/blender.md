# Blender export

`inob-scan` reads exactly what Blender's glTF exporter writes:

| In Blender | In manifest.json | Used by |
|---|---|---|
| Actions (NLA strips / actions) | `actions` (`source: clip`) | `play.action`, `ai.actions` |
| Named mesh objects | `parts` | `play.part`, `ai.parts`, `part_click`, detach/attach |
| Shape keys | `expressions` | `play.face`, `ai.expressions` |
| Shape keys named `aa`, `ih`, `ou` | `mouth` | lip sync |

Export: File > Export > glTF 2.0, format **glTF Binary (.glb)**, include Animation (all actions),
Shape Keys, and "Use Mesh Edit Mode" off. Apply scale.

## Headless export script

```python
# blender --background scene.blend --python export.py -- out/model.glb
import bpy, sys
out = sys.argv[sys.argv.index("--") + 1]
bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_animations=True,
    export_morph=True, export_apply=True, export_yup=True)
```

Then:

```bash
npm run scan && npm run validate:assets
```

VRM avatars: export from VRoid Studio or the VRM Add-on for Blender; put `.vrma` clips in
`animations/`. Expressions, humanoid bones, and mouth shapes are read from the VRM extension.

## Build prompt

> Write a Blender Python script for inob that takes a mesh, splits it into named parts by vertex
> group (for example organs), adds `aa`/`ih`/`ou` shape keys on the head mesh if missing, adds Idle /
> Hit / Death actions, and exports `model.glb`. Then run `npm run scan` and print the manifest's
> actions, parts, expressions, and mouth. Document the vertex group naming rules.
