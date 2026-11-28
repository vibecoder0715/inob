# Tauri desktop app

Any inob app is a static Vite build, so Tauri v2 can wrap it as a desktop app (for example a
transparent, always-on-top desktop pet).

## Steps

```bash
npm i -D @tauri-apps/cli
npx tauri init           # app name, window title; frontend dist: ../dist; dev url: http://localhost:5173
```

In `src-tauri/tauri.conf.json`, for a desktop pet:

```json
{ "app": { "windows": [{ "title": "inob", "width": 420, "height": 520, "transparent": true, "decorations": false, "alwaysOnTop": true }] } }
```

Create the stage with a transparent background: `createStage(el, { background: null })` and set
`html, body { background: transparent }`.

## Keys

Do not bundle keys in the app. Options: run the dev proxy as a Tauri sidecar bound to `127.0.0.1`
and read keys from the OS keychain, or use only local providers (`ollama`, `llamacpp`) with no keys.

## Build prompt

> Wrap the inob playground in a Tauri v2 desktop app. Transparent, frameless, always-on-top window
> that can be dragged by the object. Start `@inob/proxy/dev-server` as a sidecar on 127.0.0.1 with a
> random port, pass the port to the webview, and read API keys from the OS keychain (never from the
> bundle). Add a tray menu: show/hide, pause (`runtime.pause()`), quit. Keep the web build working
> unchanged. Document build commands for Windows, macOS, and Linux.
