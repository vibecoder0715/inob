import { zodToJsonSchema } from "zod-to-json-schema";
import { ObjectSchema } from "./object-schema.js";

/** JSON Schema for object.yaml, for editor completion (Requirement 12.7). */
export function objectJsonSchema(): Record<string, unknown> {
  return zodToJsonSchema(ObjectSchema, { name: "ObjectConfig", $refStrategy: "none" }) as Record<string, unknown>;
}
