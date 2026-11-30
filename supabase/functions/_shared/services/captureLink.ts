import { parseCaptureUrl } from "./captureUrl.ts";
import type {
  Capture,
  CaptureMetadataProvider,
  CaptureRepository,
  NewCapture,
} from "../domain/Capture.ts";

export type {
  CaptureMetadataProvider,
  CaptureRepository,
} from "../domain/Capture.ts";

export interface CaptureResult {
  duplicate: boolean;
  capture: Capture;
}

function optionalText(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed || undefined;
}

function limitUnicode(value: string, max: number): string {
  return [...value].slice(0, max).join("");
}

export function validateSharedText(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string" || [...value].length > 10_000)
    throw new Error("shared_text_too_long");
  return value;
}

function validateMetadataText(
  value: string | undefined,
  code: string,
): string | undefined {
  const text = value === "" ? undefined : value;
  if (text && [...text].length > 10_000) throw new Error(code);
  return text;
}

export async function captureLink(
  repository: CaptureRepository,
  metadataProvider: CaptureMetadataProvider,
  authUserId: string,
  inputUrl: string,
  sharedText?: string,
): Promise<CaptureResult> {
  const { canonicalUrl, platform } = parseCaptureUrl(inputUrl);
  const existing = await repository.findByCanonicalUrl(
    authUserId,
    canonicalUrl,
  );
  if (existing) return { duplicate: true, capture: existing };

  const metadata = await metadataProvider.fetch(canonicalUrl);
  const description = validateMetadataText(
    metadata?.description,
    "description_too_long",
  );
  const validatedSharedText = validateSharedText(sharedText);
  const thumbnailUrl = optionalText(metadata?.thumbnailUrl);
  const mediaType = optionalText(metadata?.mediaType);
  const title = limitUnicode(
    optionalText(metadata?.title) ?? "Imported recipe",
    45,
  );
  const capture: NewCapture = {
    authUserId,
    canonicalUrl,
    platform,
    title,
    ...(description ? { description } : {}),
    ...(validatedSharedText ? { sharedText: validatedSharedText } : {}),
    ...(optionalText(metadata?.authorName)
      ? { authorName: optionalText(metadata?.authorName) }
      : {}),
    ...(optionalText(metadata?.externalPostId)
      ? { externalPostId: optionalText(metadata?.externalPostId) }
      : {}),
    ...(thumbnailUrl ? { thumbnailUrl } : {}),
    ...(mediaType ? { mediaType } : {}),
  };

  const saved = await repository.save(capture);
  return "duplicate" in saved ? saved : { duplicate: false, capture: saved };
}
