import { initState, buildMenu, timerIntervals, type Manifest, type Menu, type ObjectConfig, type ObjectState } from "@inob/core";
import type { RenderAdapter } from "@inob/adapters/render";
import { HeldQueue } from "./held-queue.js";
import type { BusEvent } from "./event-bus.js";

export interface ObjectInstance {
  id: string;
  config: ObjectConfig;
  manifest: Manifest;
  /** Persona text (inline, or loaded from persona.md). */
  persona: string;
  state: ObjectState;
  menu: Menu;
  render: RenderAdapter;
  history: { user: string; assistant: string }[];
  lastLineIndex: Map<string, number>;
  abort?: AbortController | undefined;
  quotaUntil: number;
  intervals: Record<string, number | null>;
  held: HeldQueue<BusEvent>;
  busy: boolean;
  resolve: (rel: string) => string;
  seq: number;
}

export function makeInstance(
  id: string, config: ObjectConfig, manifest: Manifest, persona: string, render: RenderAdapter, resolve: (rel: string) => string,
): ObjectInstance {
  const state = initState(config);
  return {
    id, config, manifest, persona, state, menu: buildMenu(config, manifest), render,
    history: [], lastLineIndex: new Map(), quotaUntil: 0,
    intervals: timerIntervals(config, state), held: new HeldQueue(32), busy: false, resolve, seq: 0,
  };
}
