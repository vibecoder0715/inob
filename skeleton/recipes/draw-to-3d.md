# Drawing to object

## 2D (in the browser, no server)

A user drawing becomes a sprite object at runtime:

1. Render the drawing into frames on a canvas (e.g. idle frames with small offsets, a `mouth_open` frame).
2. Build Aseprite-style JSON (`frames`, `meta.image`, `meta.frameTags`).
3. `scanSpriteSheet(json, pngBytes, { objectId, config })` from `@inob/scan/browser` gives the same
   manifest the Node scanner would write. Procedural actions (`hop`, `spin`, `shake`, ...) are added
   when there are no tags.
4. `validateObject(yamlText, manifest, files)` returns the same findings as `npm run validate:assets`.
5. `runtime.addObjectFromData({ config, manifest, baseUrl })` puts it on stage (use object URLs for the PNG).

## 3D

Image-to-3D tools change often; check each output's license before shipping it. Options:
a local open model (for example TripoSR or Hunyuan3D, run on your own GPU), a hosted service, or
modelling in Blender (see [blender.md](blender.md)). Export `.glb`, drop it in a folder with an
`object.yaml`, run `npm run scan`. A model with no clips still moves: it gets procedural actions.

## Build prompt

> Add a "draw a monster" feature to an inob app. A canvas lets the user draw; on submit, generate
> 4 idle frames and a mouth frame from the drawing, build Aseprite JSON, call `scanSpriteSheet` and
> `validateObject` from `@inob/scan/browser`, then `runtime.addObjectFromData` with a generated
> object.yaml (persona from a short text field, barks, and `on.slash`/`on.click` rules). Show
> validation findings to the user. Nothing is uploaded. Tests cover the JSON builder and the generated
> YAML passing validation.
