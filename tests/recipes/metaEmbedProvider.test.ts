import { describe, expect, it, vi } from "vitest";
import { createMetaEmbedProvider } from "../../supabase/functions/_shared/data/metaEmbedProvider";
import { socialPostTarget } from "../../supabase/functions/_shared/domain/SocialEmbed";

const instagram = socialPostTarget("https://instagram.com/reel/ABC/")!;
const video = socialPostTarget("https://facebook.com/share/v/ABC/")!;
const photo = socialPostTarget("https://facebook.com/photo?fbid=123")!;

describe("Meta embed discovery", () => {
  it.each([
    [
      instagram,
      "instagram_oembed",
      "rich",
      '<blockquote class="instagram-media"></blockquote>',
    ],
    [video, "oembed_video", "video", '<div class="fb-video"></div>'],
    [photo, "oembed_post", "rich", '<div class="fb-post"></div>'],
  ] as const)(
    "returns only a validated reference for $endpoint",
    async (target, endpoint, type, html) => {
      const fetcher = vi.fn(async () => Response.json({ type, html }));
      const result = await createMetaEmbedProvider(fetcher).discover(target);

      expect(fetcher).toHaveBeenCalledWith(
        `https://graph.facebook.com/v27.0/${endpoint}?url=${encodeURIComponent(target.reference.postUrl)}&omitscript=true`,
        expect.objectContaining({ redirect: "error" }),
      );
      expect(result).toEqual({
        status: "available",
        reference: target.reference,
      });
    },
  );

  it("does not send an invalid reference upstream", async () => {
    const fetcher = vi.fn();
    const target = {
      ...instagram,
      reference: {
        ...instagram.reference,
        postUrl: "https://instagram.com.evil.test/p/123/",
      },
    };
    expect(await createMetaEmbedProvider(fetcher).discover(target)).toEqual({
      status: "unsupported_or_inaccessible",
    });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it.each([
    [
      "redirect",
      () => Response.redirect("https://example.test/"),
      "temporary_failure",
    ],
    ["HTML", () => new Response("<html></html>"), "temporary_failure"],
    [
      "script only",
      () => Response.json({ type: "rich", html: "<script></script>" }),
      "unsupported_or_inaccessible",
    ],
    [
      "oversized JSON",
      () => Response.json({ html: "a".repeat(65_537) }),
      "temporary_failure",
    ],
    [
      "private post",
      () => new Response(null, { status: 404 }),
      "unsupported_or_inaccessible",
    ],
    [
      "rate limit",
      () => new Response(null, { status: 429 }),
      "temporary_failure",
    ],
  ] as const)(
    "handles %s without returning a reference",
    async (_name, response, status) => {
      expect(
        await createMetaEmbedProvider(async () => response()).discover(
          instagram,
        ),
      ).toEqual({ status });
    },
  );

  it("bounds stalled response bodies", async () => {
    vi.useFakeTimers();
    try {
      const cancel = vi.fn();
      const stream = new ReadableStream({ cancel });
      const result = createMetaEmbedProvider(
        async () =>
          new Response(stream, {
            headers: { "content-type": "application/json" },
          }),
      ).discover(instagram);

      await vi.advanceTimersByTimeAsync(4_000);

      expect(await result).toEqual({ status: "temporary_failure" });
      expect(cancel).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it("cancels an oversized response before reading it", async () => {
    const cancel = vi.fn();
    const response = new Response(new ReadableStream({ cancel }), {
      headers: {
        "content-type": "application/json",
        "content-length": "65537",
      },
    });

    const result = await createMetaEmbedProvider(async () => response).discover(
      instagram,
    );

    expect(result).toEqual({ status: "temporary_failure" });
    expect(cancel).toHaveBeenCalledOnce();
  });
});
