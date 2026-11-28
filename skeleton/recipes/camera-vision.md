# Camera vision: hands as input

## Already in the skeleton

- `createCameraPipeline({ stageEl, vision, onGesture })`: asks for the camera only in `startCamera()`,
  maps landmarks to stage coordinates (mirrored selfie view), and runs a windowed `SwipeDetector`.
  Mouse/touch drags and arrow keys produce the **same** `Gesture` shape, so apps work with no camera.
- `createMediaPipeHands(load, { wasmBase, modelUrl })`: plug for `@mediapipe/tasks-vision`.
- `gestureToEvents(rt, g, { hitTest })`: publishes `gesture` and `slash` events (with `damage` from
  speed) to the object under the gesture. Rules decide what happens.
- Camera frames are processed in the browser and never sent anywhere.

## Wiring

```bash
npm i @mediapipe/tasks-vision
# self-host: copy node_modules/@mediapipe/tasks-vision/wasm to public/mediapipe/wasm
# and download hand_landmarker.task (Apache-2.0) to public/mediapipe/
```

```ts
import { createCameraPipeline, createMediaPipeHands } from "@inob/adapters/vision";
import { gestureToEvents } from "@inob/runtime";
const vision = createMediaPipeHands(() => import("@mediapipe/tasks-vision"), {
  wasmBase: "/mediapipe/wasm", modelUrl: "/mediapipe/hand_landmarker.task",
});
const cam = createCameraPipeline({ stageEl, vision, showPreview: true, onGesture: (g) => gestureToEvents(rt, g, { hitTest }) });
button.onclick = () => cam.startCamera();
```

In `object.yaml`, react to it like any event:

```yaml
on:
  slash:
    do: [ { dec: hp, by: event.damage } ]
    play: { action: Hit, sound: hit, bark: hurt }
```

## Build prompt

> Extend the inob skeleton with webcam hand input. Use `createCameraPipeline`, `createMediaPipeHands`,
> and `gestureToEvents`; do not change `@inob/core`. Add: (1) a camera button that starts the camera
> only on click and shows a mirrored, semi-transparent preview behind the stage; (2) pose detection
> (point, pinch, open palm) as a pure function over the 21 landmarks with unit tests; (3) a sword
> trail overlay drawn from `HandFrame` data on a 2D canvas; (4) pausing detection when
> `runtime.isPaused()` or the tab is hidden; (5) a clear message and the mouse/keyboard fallback
> when the camera is denied or missing. No camera frame may leave the browser. Self-host the MediaPipe
> WASM and model; pin versions. Tests use recorded landmark arrays, never a real camera.
