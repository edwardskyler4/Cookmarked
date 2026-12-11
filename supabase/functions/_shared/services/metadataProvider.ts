import type {
  CaptureMetadata,
  CaptureMetadataProvider,
} from "../domain/Capture.ts";

const MAX_REDIRECTS = 5;
const MAX_RESPONSE_BYTES = 10_000_000;
const REQUEST_TIMEOUT_MS = 8_000;

function safeUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    const host = url.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      host.endsWith(".test") ||
      host.endsWith(".invalid") ||
      host.includes(":")
    )
      return null;
    if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) return null;
    return url;
  } catch {
    return null;
  }
}

function safeFetchUrl(value: string): boolean {
  const url = safeUrl(value);
  if (!url || url.port) return false;
  return [
    "facebook.com",
    "fb.watch",
    "instagram.com",
    "instagr.am",
    "pinterest.com",
    "pin.it",
  ].some(
    (domain) => url.hostname === domain || url.hostname.endsWith(`.${domain}`),
  );
}

async function readBody(
  response: Response,
  signal: AbortSignal,
): Promise<string | null> {
  const length = Number(response.headers.get("content-length"));
  if (Number.isFinite(length) && length > MAX_RESPONSE_BYTES) {
    void response.body?.cancel().catch(() => {});
    return null;
  }
  if (!response.body) return null;
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  const onAbort = () => {
    void reader.cancel().catch(() => {});
  };
  signal.addEventListener("abort", onAbort, { once: true });
  try {
    while (true) {
      if (signal.aborted) return null;
      const next = await reader.read();
      if (signal.aborted) return null;
      if (next.done) break;
      total += next.value.byteLength;
      if (total > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(next.value);
    }
  } finally {
    signal.removeEventListener("abort", onAbort);
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

function decode(value: string): string {
  return value
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">");
}

function extract(html: string, pageUrl: string): CaptureMetadata {
  const values: Record<string, string> = {};
  for (const match of html.matchAll(/<meta\b[^>]*>/gis)) {
    const attributes: Record<string, string> = {};
    for (const attribute of match[0].matchAll(
      /([\w:-]+)\s*=\s*(["'])(.*?)\2/gs,
    ))
      attributes[attribute[1].toLowerCase()] = decode(attribute[3]);
    const key = (attributes.property ?? attributes.name ?? "").toLowerCase();
    if (key && attributes.content?.trim() && !values[key])
      values[key] = attributes.content;
  }
  const result: CaptureMetadata = {};
  const title = values["og:title"] ?? values["twitter:title"];
  const description = values["og:description"] ?? values.description;
  const image = values["og:image"] ?? values["twitter:image"];
  if (title) result.title = title;
  if (description) result.description = description;
  if (values["og:type"]) result.mediaType = values["og:type"];
  if (image) {
    const resolved = safeUrl(new URL(image, pageUrl).href);
    if (resolved) result.thumbnailUrl = resolved.href;
  }
  return result;
}

export function createHttpMetadataProvider(
  fetcher: typeof fetch = fetch,
): CaptureMetadataProvider {
  return {
    async fetch(canonicalUrl) {
      let current = canonicalUrl;
      for (let redirect = 0; redirect <= MAX_REDIRECTS; redirect += 1) {
        if (!safeFetchUrl(current)) return null;
        const controller = new AbortController();
        const timeout = setTimeout(
          () => controller.abort(),
          REQUEST_TIMEOUT_MS,
        );
        try {
          const response = await fetcher(current, {
            redirect: "manual",
            signal: controller.signal,
            headers: { Accept: "text/html,application/xhtml+xml" },
          });
          if (response.status >= 300 && response.status < 400) {
            const location = response.headers.get("location");
            if (!location || redirect === MAX_REDIRECTS) return null;
            current = new URL(location, current).href;
            continue;
          }
          if (
            !response.ok ||
            !/text\/html|application\/xhtml\+xml/i.test(
              response.headers.get("content-type") ?? "text/html",
            )
          )
            return null;
          const body = await readBody(response, controller.signal);
          const redirectMetadata =
            current !== canonicalUrl ? { resolvedUrl: current } : null;
          if (body === null) return redirectMetadata;
          return {
            ...extract(body, current),
            ...redirectMetadata,
          };
        } catch {
          return null;
        } finally {
          clearTimeout(timeout);
        }
      }
      return null;
    },
  };
}
