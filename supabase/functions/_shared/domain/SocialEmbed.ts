export interface SocialEmbed {
  platform: "Facebook" | "Instagram";
  postUrl: string;
}

export interface SocialPostTarget {
  reference: SocialEmbed;
  kind: "post" | "video";
}

export type EmbedDiscovery =
  | { status: "available"; reference: SocialEmbed }
  | { status: "unsupported_or_inaccessible" | "temporary_failure" };

export interface EmbedProvider {
  discover(target: SocialPostTarget): Promise<EmbedDiscovery>;
}

export function socialPostTarget(input: string): SocialPostTarget | null {
  if (input.length > 2048) return null;
  // Keep this authority and path parsing aligned with recipe_embed_matches.
  const parts =
    /^https:\/\/([a-z0-9.-]+)(?::443)?(\/[^?#]*)?(?:\?([^#]*))?(?:#.*)?$/i.exec(
      input,
    );
  if (!parts) return null;
  const host = parts[1].toLowerCase();
  const path = (parts[2] ?? "").replace(/\/$/, "");
  if (["instagram.com", "www.instagram.com", "instagr.am"].includes(host)) {
    if (!/^\/(p|reel|tv)\/[A-Za-z0-9_-]+$/.test(path)) return null;
    return {
      reference: {
        platform: "Instagram",
        postUrl: `https://www.instagram.com${path}/`,
      },
      kind: path.startsWith("/p/") ? "post" : "video",
    };
  }

  const facebook = (
    kind: SocialPostTarget["kind"],
    postUrl: string,
  ): SocialPostTarget => ({
    reference: { platform: "Facebook", postUrl },
    kind,
  });
  if (host === "fb.watch" && /^\/[A-Za-z0-9_-]+$/.test(path)) {
    return facebook("video", `https://fb.watch${path}/`);
  }
  if (
    ![
      "facebook.com",
      "www.facebook.com",
      "m.facebook.com",
      "web.facebook.com",
    ].includes(host)
  ) {
    return null;
  }

  const base = "https://www.facebook.com";
  if (
    /^\/(reel\/\d+|share\/[rv]\/[A-Za-z0-9_-]+|[A-Za-z0-9._-]+\/videos\/\d+)$/.test(
      path,
    )
  ) {
    return facebook("video", `${base}${path}/`);
  }
  if (
    /^\/(share\/(p\/)?[A-Za-z0-9_-]+|[A-Za-z0-9._-]+\/posts\/[A-Za-z0-9_-]+|groups\/[A-Za-z0-9._-]+\/(posts|permalink)\/\d+)$/.test(
      path,
    )
  ) {
    return facebook("post", `${base}${path}/`);
  }
  const video = path === "/watch" || path === "/video.php";
  if (video || path === "/photo" || path === "/photo.php") {
    const key = video ? "v" : "fbid";
    const ids = (parts[3] ?? "")
      .split("&")
      .filter((pair) => pair === key || pair.startsWith(`${key}=`))
      .map((pair) => pair.slice(key.length + 1));
    if (ids.length === 1 && /^\d+$/.test(ids[0])) {
      return facebook(
        video ? "video" : "post",
        `${base}${path}?${key}=${ids[0]}`,
      );
    }
  }
  return null;
}

export function isFacebookShareUrl(url: string): boolean {
  const target = socialPostTarget(url);
  if (target?.reference.platform !== "Facebook") return false;
  const post = new URL(target.reference.postUrl);
  return post.hostname === "fb.watch" || post.pathname.startsWith("/share/");
}

export function matchingSocialEmbed(
  value: unknown,
  sourceUrl: string,
): SocialEmbed | undefined {
  const target = socialPostTarget(sourceUrl);
  if (!target || !value || typeof value !== "object") return undefined;
  const embed = value as Partial<SocialEmbed>;
  if (
    embed.platform === target.reference.platform &&
    embed.postUrl === target.reference.postUrl
  ) {
    return target.reference;
  }
  return undefined;
}
