// Incremental reply pipeline for the slow lane: chunks in, validated tags + speakable sentences out.
// tag parser -> response validator -> sentence chunker -> sanitizer. Pure (no timers, no I/O).
import { StreamTagParser, type StreamItem } from "./tag-parser.js";
import { validateStream, type ValidatedItem } from "./validator.js";
import { SentenceChunker } from "../text/chunker.js";
import { sanitize, type DisplaySpan } from "../text/sanitizer.js";
import type { ObjectConfig } from "../schema/object-schema.js";
import type { Manifest } from "../manifest/manifest-types.js";
import type { Menu } from "../prompt/builder.js";

export interface ReplySentence { raw: string; speech: string; display: DisplaySpan[] }
export interface ReplyStep { tags: ValidatedItem[]; sentences: ReplySentence[]; warnings: string[] }

export class ReplyStream {
  private parser = new StreamTagParser();
  private chunker = new SentenceChunker();
  private fullText = "";
  private tagList: ValidatedItem[] = [];

  constructor(private cfg: ObjectConfig, private manifest: Manifest, private menu: Menu) {}

  push(chunk: string): ReplyStep {
    return this.process(this.parser.push(chunk), false);
  }

  end(): ReplyStep {
    return this.process(this.parser.end(), true);
  }

  /** All text seen so far (tags removed, not sanitized). */
  get text(): string { return this.fullText; }
  /** All validated tags seen so far. */
  get tags(): ValidatedItem[] { return this.tagList.slice(); }

  private process(items: StreamItem[], final: boolean): ReplyStep {
    const { items: valid, warnings } = validateStream(items, this.cfg, this.manifest, this.menu);
    const tags: ValidatedItem[] = [];
    const raws: string[] = [];
    for (const it of valid) {
      if (it.type === "text") {
        this.fullText += it.value;
        raws.push(...this.chunker.push(it.value));
      } else {
        tags.push(it);
        this.tagList.push(it);
      }
    }
    if (final) raws.push(...this.chunker.end());
    const sentences = raws
      .map((raw) => { const s = sanitize(raw); return { raw, speech: s.speech, display: s.display }; })
      .filter((s) => s.speech.length > 0 || s.display.length > 0);
    return { tags, sentences, warnings };
  }
}
