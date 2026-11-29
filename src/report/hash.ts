// SHA-256 of a design's inputs: the model as JSON with sorted keys, without the
// plugins (code, not data). Any change to an input changes it, so a signed
// report names exactly what was checked.
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.keys(value as object)
      .filter((k) => k !== "plugins" && (value as Record<string, unknown>)[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical((value as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  return JSON.stringify(value);
}

export async function inputHash(model: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(canonical(model));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
