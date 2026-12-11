import type { SocialEmbed } from "./SocialEmbed.ts";

export type CapturePlatform = "Facebook" | "Instagram" | "Pinterest";
export type PostTextSource = "platform_api" | "open_graph";
export type PostTextCompleteness = "complete" | "partial" | "unknown";
export type PlatformApiStatus =
  | "available"
  | "partial"
  | "unsupported_or_inaccessible"
  | "temporary_failure"
  | "not_attempted";

export interface CaptureMetadata {
  resolvedUrl?: string;
  title?: string;
  description?: string;
  thumbnailUrl?: string;
  mediaType?: string;
  authorName?: string;
  externalPostId?: string;
}

export interface CaptureMetadataProvider {
  fetch(canonicalUrl: string): Promise<CaptureMetadata | null>;
}

export interface NewCapture {
  authUserId: string;
  canonicalUrl: string;
  platform: CapturePlatform;
  title: string;
  description?: string;
  sharedText?: string;
  authorName?: string;
  externalPostId?: string;
  thumbnailUrl?: string;
  mediaType?: string;
  postTextSource?: PostTextSource;
  postTextCompleteness?: PostTextCompleteness;
  platformApiStatus?: PlatformApiStatus;
  embed?: SocialEmbed;
}

export interface Capture extends NewCapture {
  captureId: number;
}

export interface CaptureRepository {
  findByCanonicalUrl(
    authUserId: string,
    canonicalUrl: string,
  ): Promise<Capture | null>;
  save(
    capture: NewCapture,
  ): Promise<Capture | { duplicate: boolean; capture: Capture }>;
}
