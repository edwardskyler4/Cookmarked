import {
  type EmbedProvider,
  matchingSocialEmbed,
  type SocialEmbed,
  socialPostTarget,
} from "../domain/SocialEmbed.ts";

export async function discoverSocialEmbed(
  provider: EmbedProvider | undefined,
  url: string,
): Promise<SocialEmbed | undefined> {
  const target = socialPostTarget(url);
  if (!target || !provider) return undefined;
  try {
    const result = await provider.discover(target);
    if (result.status === "available")
      return matchingSocialEmbed(result.reference, url);
  } catch {
    // Embed discovery is optional for saving a recipe and its source URL.
  }
  return undefined;
}
