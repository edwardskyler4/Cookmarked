import {
  type EmbedProvider,
  matchingSocialEmbed,
  socialPostTarget,
} from "../domain/SocialEmbed.ts";

const maxResponseBytes = 65_536;
const unavailable = { status: "unsupported_or_inaccessible" } as const;
const failure = { status: "temporary_failure" } as const;

async function readJson(
  response: Response,
  signal: AbortSignal,
): Promise<unknown> {
  if (!response.body) return null;
  if (Number(response.headers.get("content-length")) > maxResponseBytes) {
    void response.body.cancel().catch(() => {});
    return null;
  }
  const reader = response.body.getReader();
  const cancel = () => {
    void reader.cancel().catch(() => {});
  };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    const decoder = new TextDecoder();
    let size = 0;
    let text = "";
    while (!signal.aborted) {
      const { done, value } = await reader.read();
      if (signal.aborted) break;
      if (done) return JSON.parse(text + decoder.decode());
      size += value.byteLength;
      if (size > maxResponseBytes) {
        cancel();
        break;
      }
      text += decoder.decode(value, { stream: true });
    }
    return null;
  } finally {
    signal.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}

export function createMetaEmbedProvider(
  fetcher: typeof fetch = fetch,
): EmbedProvider {
  return {
    async discover(target) {
      const reference = matchingSocialEmbed(
        target.reference,
        target.reference.postUrl,
      );
      if (!reference) return unavailable;
      const instagram = reference.platform === "Instagram";
      const video =
        !instagram && socialPostTarget(reference.postUrl)?.kind === "video";
      const endpointName = instagram
        ? "instagram_oembed"
        : video
          ? "oembed_video"
          : "oembed_post";
      const endpoint = new URL(
        `https://graph.facebook.com/v27.0/${endpointName}`,
      );
      endpoint.searchParams.set("url", reference.postUrl);
      endpoint.searchParams.set("omitscript", "true");
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4_000);
      try {
        const response = await fetcher(endpoint.href, {
          redirect: "error",
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });
        if (controller.signal.aborted) return failure;
        if (!response.ok) {
          void response.body?.cancel().catch(() => {});
          return [400, 403, 404, 410].includes(response.status)
            ? unavailable
            : failure;
        }
        if (
          response.headers
            .get("content-type")
            ?.split(";")[0]
            .trim()
            .toLowerCase() !== "application/json"
        ) {
          void response.body?.cancel().catch(() => {});
          return failure;
        }
        const result = (await readJson(response, controller.signal)) as {
          type?: unknown;
          html?: unknown;
        } | null;
        if (!result || typeof result !== "object") return failure;
        const marker = instagram
          ? /^\s*<blockquote\b[^>]*\binstagram-media\b/i
          : video
            ? /^\s*<div\b[^>]*\bfb-video\b/i
            : /^\s*<div\b[^>]*\bfb-post\b/i;
        return result.type === (video ? "video" : "rich") &&
          typeof result.html === "string" &&
          marker.test(result.html)
          ? { status: "available", reference }
          : unavailable;
      } catch {
        return failure;
      } finally {
        clearTimeout(timeout);
      }
    },
  };
}
