---
inclusion: fileMatch
fileMatchPattern: "**/object.yaml"
---

# Writing object.yaml

The annotated reference is `skeleton/templates/object-template/object.yaml` (every field, passes validation).
After editing run `npm run scan` (if the model changed) and `npm run validate:assets`.

## Fields

- `name` (required, <= 80 chars), `id` (optional, `^[a-z0-9][a-z0-9-]{0,63}$`, defaults to the folder name)
- `model` (required): `.glb`, `.vrm`, or sprite `.json` (Aseprite / TexturePacker)
- `persona` (required): inline text or a `.md`/`.txt` path
- `tags`, `idle_action`, `alias` (logical -> manifest action), `procedural` (add built-in motions)
- `brain`: ordered fallback list `{ provider, model, key?, base_url_env?, temperature?, max_tokens? }`.
  `key` is an env var NAME. Local providers (ollama, lmstudio, llamacpp, koboldcpp, oobabooga) need no key.
- `ai`: `mode` (off | fallback | always), `timeout_ms`, `min_confidence`, `actions`, `expressions`,
  `parts`, `events`, `default_action`, `max_tokens`, `history`. Names must exist in manifest.json.
- `voice`: block `{ provider, key?, voice_id?, fallback: { preset, pitch, rate, lang } }` or `none`
- `decider`: `local` | `jev` | `keyword`; `decide`: named `choice` / `yesno` questions with examples
- `replies`: tier 1 `{ when: { <question>: <label> } | { default: true }, say: [...], action?, face?, sound?, emit? }`
- `sounds` (name -> file), `barks` (name -> lines, <= 120 chars each)
- `state`: `number {min,max,start}`, `enum {values,start}`, `set {start,max_size}`, `boolean {start}`
- `timers`: `{ every_ms, by_state?: { var, every_ms: { <value>: ms | 0 } } }` -> events `timer.<name>`
- `on`: event -> entry or list of entries; `when`: guards
- `fanout: { skip: [name | prefix.*] }`

## Entries (`on.<event>` and `when`)

- `if` (guard), `do` (ops), `play: { action, face, sound, bark, part, hold }`, `ask_ai` (string or
  `{ prompt, fallback }`), `emit` (names or `{ name, payload }`; payload values may be `state.<var>`
  or `event.<field>`), `claim` (text/voice only), `after_ms` + `restart` + `cancel_if` (delayed),
  `repeat` (guards only).

## Ops

`set` (to), `inc`/`dec` (by: number or `event.<field>`), `add`/`remove` (value), `toggle`.
Numbers are clamped to `[min, max]` after every write.

## Guards

`==`, `!=`, `<`, `<=`, `>`, `>=`, `and`, `or`, `not`, `in`, parentheses, numbers, strings, booleans,
identifiers. Identifiers resolve: state var, `state.<var>`, `decide.<q>`, `event.<field>`, else a literal.
Comparing different types is false.

## Evaluation order (per event)

1. matching `on.<event>` entries top to bottom (ops, then play/ask_ai/emit)
2. clamp, then `when` guards top to bottom (edge-triggered unless `repeat: true`)
3. merge: last action wins, all sounds play, emits fan out to other objects as `others.<name>`
