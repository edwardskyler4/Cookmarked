import {
  captureLink,
  validateSharedText,
  type CaptureMetadataProvider,
  type CaptureRepository,
} from "../services/captureLink.ts";
import { ApiError } from "./apiError.ts";
import { jsonResponse } from "./http.ts";
import { CaptureUrlError } from "../services/captureUrl.ts";
import type { EmbedProvider } from "../domain/SocialEmbed.ts";

export async function handleCapture(
  request: Request,
  userId: string,
  repository: CaptureRepository,
  metadataProvider: CaptureMetadataProvider,
  headers: Headers,
  embedProvider?: EmbedProvider,
): Promise<Response> {
  const limit = 64_000;
  const declared = Number(request.headers.get("content-length"));
  if (declared > limit) throw new ApiError("payload_too_large");
  const reader = request.body?.getReader();
  if (!reader) throw new ApiError("invalid_json");
  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > limit) {
        void reader.cancel();
        throw new ApiError("payload_too_large");
      }
      text += decoder.decode(chunk.value, { stream: true });
    }
    text += decoder.decode();
  } finally {
    reader.releaseLock();
  }
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new ApiError("invalid_json");
  }
  if (!body || typeof body !== "object" || Array.isArray(body))
    throw new ApiError("invalid_input");
  const input = body as Record<string, unknown>;
  if (typeof input.url !== "string" || !input.url.trim())
    throw new ApiError("missing_url");
  try {
    const result = await captureLink(
      repository,
      metadataProvider,
      userId,
      input.url,
      validateSharedText(input.sharedText),
      embedProvider,
    );
    return jsonResponse(result.duplicate ? 200 : 201, result, headers);
  } catch (error) {
    if (error instanceof Error && error.message === "shared_text_too_long")
      throw new ApiError("shared_text_too_long", "sharedText");
    if (error instanceof Error && error.message === "description_too_long")
      throw new ApiError("description_too_long");
    if (error instanceof CaptureUrlError) throw new ApiError(error.code);
    throw error;
  }
}
