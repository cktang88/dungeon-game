// LLM integration via OpenRouter (OpenAI-compatible chat completions).
// File name kept as gemini.ts so existing imports don't change.

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
export const DEFAULT_MODEL = "anthropic/claude-haiku-5.5";

const apiKey = process.env.OPENROUTER_API_KEY;

if (!apiKey) {
  throw new Error("OPENROUTER_API_KEY is not set");
}

const model = process.env.OPENROUTER_MODEL || DEFAULT_MODEL;

// Convert a Gemini-style responseSchema (OpenAPI subset: uppercase types,
// `nullable`) into standard JSON Schema for response_format json_schema.
// `nullable` is dropped rather than turned into a ["x","null"] union: every
// nullable field here is optional anyway, and the unions blow up the
// constrained-decoding grammar on some providers (Anthropic rejects it).
export function toJsonSchema(schema: any): any {
  if (Array.isArray(schema)) return schema.map(toJsonSchema);
  if (!schema || typeof schema !== "object") return schema;

  const { nullable, type, properties, items, ...rest } = schema;
  const out: any = { ...rest };
  if (type !== undefined) out.type = String(type).toLowerCase();
  if (properties) {
    out.properties = Object.fromEntries(
      Object.entries(properties).map(([k, v]) => [k, toJsonSchema(v)])
    );
  }
  if (items) out.items = toJsonSchema(items);
  return out;
}

// Strict variant for meta/ models (muse-ember): closed objects, every key
// required, optional/nullable keys become a union with null. With the open
// schema above muse invented keys and placeholder output.
export function toStrictJsonSchema(schema: any, optional = false): any {
  const t = String(schema.type).toLowerCase();
  const out: any = {};
  if (t === "object") {
    const req = new Set<string>(schema.required || []);
    const props = schema.properties || {};
    out.type = "object";
    out.properties = Object.fromEntries(
      Object.entries(props).map(([k, v]) => [k, toStrictJsonSchema(v, !req.has(k))])
    );
    out.required = Object.keys(props);
    out.additionalProperties = false;
  } else if (t === "array") {
    out.type = "array";
    out.items = toStrictJsonSchema(schema.items);
  } else {
    out.type = t;
  }
  if (optional || schema.nullable) out.type = [out.type, "null"];
  return out;
}

// Strict output fills absent optional keys with null; drop them so callers
// see the same shape as before (missing keys, not nulls).
function dropNulls(value: any): any {
  if (Array.isArray(value)) return value.map(dropNulls);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value).filter(([, v]) => v !== null).map(([k, v]) => [k, dropNulls(v)])
  );
}

async function chat(prompt: string, responseFormat?: any): Promise<string> {
  const res = await fetch(OPENROUTER_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [{ role: "user", content: prompt }],
      // reasoning models spend tokens before answering; leave ample room
      max_tokens: 16000,
      // prefer Meta's own (faster) endpoint for muse-ember, fall back if down
      ...(model.startsWith("meta/") ? { provider: { order: ["meta"], allow_fallbacks: true } } : {}),
      ...(responseFormat ? { response_format: responseFormat } : {}),
    }),
  });

  if (!res.ok) {
    throw new Error(`OpenRouter API error: ${res.status} ${await res.text()}`);
  }

  const data: any = await res.json();
  const text: string | undefined = data?.choices?.[0]?.message?.content;
  if (!text) {
    throw new Error("No text response received from OpenRouter");
  }
  return text;
}

// Strip ```json fences some models add even in JSON mode.
function stripFences(text: string): string {
  const m = text.trim().match(/^```(?:json)?\s*([\s\S]*?)\s*```$/);
  return m ? m[1] : text;
}

export async function generateContent(prompt: string): Promise<string> {
  return chat(prompt);
}

export async function generateStructuredContent<T>(
  prompt: string,
  schema: any,
  opts: { strict?: boolean } = {}
): Promise<T> {
  // meta/ models get a strict schema unless the caller opts out (the
  // GameState schema has dynamic room keys and can't be closed).
  if (model.startsWith("meta/") && opts.strict !== false) {
    const text = await chat(prompt, {
      type: "json_schema",
      json_schema: { name: "response", strict: true, schema: toStrictJsonSchema(schema) },
    });
    return dropNulls(JSON.parse(stripFences(text))) as T;
  }
  const jsonSchema = toJsonSchema(schema);
  let text: string;
  try {
    text = await chat(prompt, {
      type: "json_schema",
      json_schema: { name: "response", strict: false, schema: jsonSchema },
    });
  } catch (err) {
    // Some providers reject large schemas (e.g. the full GameState schema);
    // fall back to plain JSON mode with the schema given in the prompt.
    if (!(err instanceof Error && err.message.includes("OpenRouter API error: 400"))) throw err;
    text = await chat(
      `${prompt}\n\nYour response must be a single JSON object matching this JSON Schema:\n${JSON.stringify(jsonSchema)}`,
      { type: "json_object" }
    );
  }
  return JSON.parse(stripFences(text)) as T;
}
