import { describe, expect, it, vi } from "vitest";
import { createHttpMetadataProvider } from "../../supabase/functions/_shared/services/metadataProvider";

describe("createHttpMetadataProvider", () => {
  it.each(["declared", "streamed"])(
    "keeps the final URL when the redirected HTML exceeds the %s size limit",
    async (size) => {
      const directUrl = "https://www.facebook.com/reel/123/";
      const response =
        size === "declared"
          ? new Response("unread", {
              headers: {
                "content-type": "text/html",
                "content-length": "10000001",
              },
            })
          : new Response(new Uint8Array(10_000_001));
      const fetcher = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(Response.redirect(directUrl))
        .mockResolvedValueOnce(response);

      await expect(
        createHttpMetadataProvider(fetcher).fetch(
          "https://www.facebook.com/share/r/ABC/",
        ),
      ).resolves.toEqual({ resolvedUrl: directUrl });
    },
  );

  it("reports the final page URL for a Facebook share link", async () => {
    const directUrl = "https://www.facebook.com/reel/123/";
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.redirect(directUrl))
      .mockResolvedValueOnce(
        new Response('<meta property="og:title" content="Pasta">', {
          headers: { "Content-Type": "text/html" },
        }),
      );

    await expect(
      createHttpMetadataProvider(fetcher).fetch(
        "https://www.facebook.com/share/r/ABC/",
      ),
    ).resolves.toMatchObject({ title: "Pasta", resolvedUrl: directUrl });
  });

  it("extracts metadata from a response at the 10 MB limit", async () => {
    const tag = '<meta property="og:title" content="Soup">';
    const body = tag + " ".repeat(10_000_000 - tag.length);
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(body, { headers: { "content-type": "text/html" } }),
      );

    await expect(
      createHttpMetadataProvider(fetcher).fetch("https://instagram.com/reel/1"),
    ).resolves.toEqual({ title: "Soup" });
  });

  it("cancels a response that declares more than 10 MB", async () => {
    const cancel = vi.fn();
    const response = new Response(new ReadableStream({ cancel }), {
      headers: { "content-type": "text/html", "content-length": "10000001" },
    });
    await createHttpMetadataProvider(async () => response).fetch(
      "https://www.facebook.com/reel/123/",
    );
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("returns the fallback when a streamed response exceeds 10 MB", async () => {
    const body = "x".repeat(10_000_001);
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(body, { headers: { "content-type": "text/html" } }),
      );

    await expect(
      createHttpMetadataProvider(fetcher).fetch("https://instagram.com/reel/1"),
    ).resolves.toBeNull();
  });

  it("rejects redirects to unrelated HTTPS hosts", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(null, {
        status: 302,
        headers: { Location: "https://example.com/private" },
      }),
    );
    await expect(
      createHttpMetadataProvider(fetcher).fetch(
        "https://www.instagram.com/p/1",
      ),
    ).resolves.toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("does not fetch supported hosts on a nonstandard port", async () => {
    const fetcher = vi.fn<typeof fetch>();
    await expect(
      createHttpMetadataProvider(fetcher).fetch(
        "https://www.instagram.com:8443/p/1",
      ),
    ).resolves.toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("returns a fallback when the response body stalls past the timeout", async () => {
    vi.useFakeTimers();
    try {
      const body = new ReadableStream<Uint8Array>({ start() {} });
      const fetcher = vi
        .fn<typeof fetch>()
        .mockResolvedValue(
          new Response(body, { headers: { "content-type": "text/html" } }),
        );
      const result = createHttpMetadataProvider(fetcher).fetch(
        "https://instagram.com/p/1",
      );
      await vi.advanceTimersByTimeAsync(8000);
      await expect(result).resolves.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  }, 1500);
  it("extracts Open Graph metadata from an HTML response", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(
          '<meta property="og:title" content="One-pot pasta"><meta property="og:description" content="A quick dinner"><meta property="og:image" content="https://cdn.example.com/pasta.jpg">',
          { status: 200, headers: { "Content-Type": "text/html" } },
        ),
      );

    const provider = createHttpMetadataProvider(fetcher);

    await expect(
      provider.fetch("https://www.instagram.com/p/ABC123/"),
    ).resolves.toEqual({
      title: "One-pot pasta",
      description: "A quick dinner",
      thumbnailUrl: "https://cdn.example.com/pasta.jpg",
    });
  });

  it("follows a safe HTTPS redirect and returns a fallback for unavailable pages", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(null, {
          status: 302,
          headers: { Location: "https://www.instagram.com/p/ABC123/" },
        }),
      )
      .mockResolvedValueOnce(new Response("not html", { status: 503 }));

    const provider = createHttpMetadataProvider(fetcher);

    await expect(
      provider.fetch("https://instagr.am/p/ABC123/"),
    ).resolves.toBeNull();
    expect(fetcher).toHaveBeenNthCalledWith(
      2,
      "https://www.instagram.com/p/ABC123/",
      expect.any(Object),
    );
  });

  it.each([
    "http://127.0.0.1/admin",
    "http://169.254.169.254/latest/meta-data",
  ])(
    "does not follow redirects to private or local addresses: %s",
    async (location) => {
      const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
        new Response(null, {
          status: 302,
          headers: { Location: location },
        }),
      );

      const provider = createHttpMetadataProvider(fetcher);

      await expect(
        provider.fetch("https://www.facebook.com/share/recipe123"),
      ).resolves.toBeNull();
      expect(fetcher).toHaveBeenCalledTimes(1);
    },
  );
});
