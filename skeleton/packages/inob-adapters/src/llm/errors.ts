export type LlmErrorKind = "rate_limit" | "provider_error" | "aborted";

export class LlmError extends Error {
  constructor(public kind: LlmErrorKind, public status?: number, msg?: string) {
    super(msg ?? (status ? `${kind} (HTTP ${status})` : kind));
    this.name = "LlmError";
  }
}

/** HTTP status -> error kind (Requirement 54.4, 54.5). */
export function errorForStatus(status: number, body = ""): LlmError {
  if (status === 429) return new LlmError("rate_limit", 429, body.slice(0, 200) || undefined);
  return new LlmError("provider_error", status, body.slice(0, 200) || undefined);
}
