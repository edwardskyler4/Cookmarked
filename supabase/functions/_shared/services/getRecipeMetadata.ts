import {
  RecipeMetadataError,
  type RecipeMetadata,
} from "../domain/RecipeMetadata.ts";
import type { CaptureMetadataProvider } from "../domain/Capture.ts";
import { isFacebookShareUrl, socialPostTarget } from "../domain/SocialEmbed.ts";
function validateSourceUrl(value: unknown): URL | null {
  if (typeof value !== "string" || value.length > 2048) {
    return null;
  }

  let url: URL;

  try {
    url = new URL(value);
  } catch {
    return null;
  }

  if (url.protocol !== "https:") {
    return null;
  }

  if (url.username || url.password) {
    return null;
  }

  const hostname = url.hostname.toLowerCase();

  // Reject local and internal hostnames.
  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname.endsWith(".test") ||
    hostname.endsWith(".invalid")
  ) {
    return null;
  }

  // Reject IP-address destinations.
  if (
    hostname.startsWith("[") ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname) ||
    hostname.includes(":")
  ) {
    return null;
  }

  return url;
}

function detectPlatform(url: URL): RecipeMetadata["platform"] | null {
  const hostname = url.hostname.toLowerCase();

  const matchesDomain = (domain: string) =>
    hostname === domain || hostname.endsWith(`.${domain}`);

  if (matchesDomain("instagram.com") || matchesDomain("instagr.am")) {
    return "Instagram";
  }

  if (matchesDomain("facebook.com") || matchesDomain("fb.watch")) {
    return "Facebook";
  }

  if (matchesDomain("pinterest.com") || matchesDomain("pin.it")) {
    return "Pinterest";
  }

  return null;
}

export async function getRecipeMetadata(
  value: unknown,
  provider?: CaptureMetadataProvider,
): Promise<RecipeMetadata> {
  const sourceUrl = validateSourceUrl(value);
  if (!sourceUrl) throw new RecipeMetadataError("invalid_source_url");
  const platform = detectPlatform(sourceUrl);
  if (!platform) throw new RecipeMetadataError("unsupported_platform");
  const metadata = await provider?.fetch(sourceUrl.href);
  const resolved =
    metadata?.resolvedUrl && isFacebookShareUrl(sourceUrl.href)
      ? socialPostTarget(metadata.resolvedUrl)?.reference
      : undefined;
  const resolvedPostUrl =
    resolved?.platform === "Facebook" && !isFacebookShareUrl(resolved.postUrl)
      ? resolved.postUrl
      : undefined;
  return {
    title: metadata?.title ?? null,
    description: metadata?.description ?? null,
    thumbnailUrl: metadata?.thumbnailUrl ?? null,
    platform,
    sourceUrl: sourceUrl.href,
    ...(resolvedPostUrl ? { resolvedPostUrl } : {}),
  };
}
