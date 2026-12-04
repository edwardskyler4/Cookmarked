import { describe, expect, it, vi } from "vitest";
import {
  captureLink,
  type CaptureMetadataProvider,
  type CaptureRepository,
} from "../../supabase/functions/_shared/services/captureLink";

const metadata = {
  title: "One-pot pasta",
  description: "A quick dinner",
  thumbnailUrl: "https://cdn.example.test/pasta.jpg",
};

function repository() {
  return {
    findByCanonicalUrl: vi.fn().mockResolvedValue(null),
    save: vi.fn().mockImplementation(async (capture) => ({
      captureId: 7,
      ...capture,
    })),
  } satisfies CaptureRepository;
}

describe("captureLink", () => {
  it("persists a discovered reference without changing the shared URL", async () => {
    const repo = repository();
    const embed = {
      platform: "Instagram" as const,
      postUrl: "https://www.instagram.com/p/ABC/",
    };
    const discover = vi
      .fn()
      .mockResolvedValue({ status: "available", reference: embed });

    await captureLink(
      repo,
      { fetch: async () => metadata },
      "owner",
      "https://instagram.com/p/ABC/?igsh=tracking#comment",
      "shared",
      { discover },
    );

    expect(repo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        canonicalUrl: "https://instagram.com/p/ABC/?igsh=tracking",
        embed,
        platformApiStatus: "not_attempted",
      }),
    );
  });

  it("saves a manual capture when discovery fails unexpectedly", async () => {
    const repo = repository();
    const discover = vi.fn().mockRejectedValue(new Error("upstream failure"));

    const result = await captureLink(
      repo,
      { fetch: async () => null },
      "owner",
      "https://instagram.com/p/ABC/",
      undefined,
      { discover },
    );

    expect(discover).toHaveBeenCalledOnce();
    expect(result.capture).not.toHaveProperty("embed");
    expect(result.capture.title).toBe("Imported recipe");
  });

  it("retries a timed-out embed discovery when the same link is reimported", async () => {
    const repo = repository();
    const url = "https://www.instagram.com/p/Retry/";
    const embed = { platform: "Instagram" as const, postUrl: url };
    const discover = vi
      .fn()
      .mockRejectedValueOnce(new DOMException("Timed out", "TimeoutError"))
      .mockResolvedValueOnce({ status: "available", reference: embed });
    const provider = { fetch: vi.fn().mockResolvedValue(metadata) };

    const first = await captureLink(repo, provider, "owner", url, undefined, {
      discover,
    });
    expect(first.capture.canonicalUrl).toBe(url);
    expect(first.capture.embed).toBeUndefined();
    repo.findByCanonicalUrl.mockResolvedValue(first.capture);
    repo.save.mockResolvedValueOnce({
      duplicate: true,
      capture: { ...first.capture, embed },
    });

    await expect(
      captureLink(repo, provider, "owner", url, undefined, { discover }),
    ).resolves.toEqual({
      duplicate: true,
      capture: { ...first.capture, embed },
    });
    expect(provider.fetch).toHaveBeenCalledOnce();
    expect(repo.save).toHaveBeenLastCalledWith(
      expect.objectContaining({ canonicalUrl: url, embed }),
    );
  });

  it("records Open Graph text as a preview with unknown completeness", async () => {
    const repo = repository();
    await captureLink(
      repo,
      { fetch: vi.fn().mockResolvedValue({ description: "A preview" }) },
      "owner",
      "https://instagram.com/p/1",
    );

    expect(repo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        postTextSource: "open_graph",
        postTextCompleteness: "unknown",
        platformApiStatus: "not_attempted",
      }),
    );
  });

  it("detects, enriches, and saves a user-owned capture", async () => {
    const repo = repository();
    const provider: CaptureMetadataProvider = {
      fetch: vi.fn().mockResolvedValue(metadata),
    };

    const result = await captureLink(
      repo,
      provider,
      "authenticated-user",
      "https://www.instagram.com/p/ABC123/#comments",
    );

    expect(result).toEqual({
      duplicate: false,
      capture: {
        captureId: 7,
        authUserId: "authenticated-user",
        canonicalUrl: "https://www.instagram.com/p/ABC123/",
        platform: "Instagram",
        title: "One-pot pasta",
        description: "A quick dinner",
        postTextSource: "open_graph",
        postTextCompleteness: "unknown",
        platformApiStatus: "not_attempted",
        thumbnailUrl: "https://cdn.example.test/pasta.jpg",
      },
    });
    expect(provider.fetch).toHaveBeenCalledWith(
      "https://www.instagram.com/p/ABC123/",
    );
    expect(repo.save).toHaveBeenCalledWith({
      authUserId: "authenticated-user",
      canonicalUrl: "https://www.instagram.com/p/ABC123/",
      platform: "Instagram",
      title: "One-pot pasta",
      description: "A quick dinner",
      postTextSource: "open_graph",
      postTextCompleteness: "unknown",
      platformApiStatus: "not_attempted",
      thumbnailUrl: "https://cdn.example.test/pasta.jpg",
    });
  });

  it("returns an existing user-owned capture without fetching metadata", async () => {
    const existing = {
      captureId: 12,
      authUserId: "authenticated-user",
      canonicalUrl: "https://www.pinterest.com/pin/123/",
      platform: "Pinterest" as const,
      title: "Saved pin",
    };
    const repo = repository();
    repo.findByCanonicalUrl.mockResolvedValue(existing);
    const provider: CaptureMetadataProvider = {
      fetch: vi.fn(),
    };

    await expect(
      captureLink(repo, provider, "authenticated-user", existing.canonicalUrl),
    ).resolves.toEqual({ duplicate: true, capture: existing });
    expect(provider.fetch).not.toHaveBeenCalled();
    expect(repo.save).not.toHaveBeenCalled();
  });

  it("saves a deterministic manual-review fallback when metadata is missing", async () => {
    const repo = repository();
    const provider: CaptureMetadataProvider = {
      fetch: vi.fn().mockResolvedValue(null),
    };

    await captureLink(
      repo,
      provider,
      "authenticated-user",
      "https://www.facebook.com/share/recipe123",
    );

    expect(repo.save).toHaveBeenCalledWith({
      authUserId: "authenticated-user",
      canonicalUrl: "https://www.facebook.com/share/recipe123",
      platform: "Facebook",
      title: "Imported recipe",
      platformApiStatus: "not_attempted",
    });
  });

  it("preserves shared text separately when metadata is unavailable", async () => {
    const repo = repository();
    const provider: CaptureMetadataProvider = {
      fetch: vi.fn().mockResolvedValue(null),
    };

    await captureLink(
      repo,
      provider,
      "authenticated-user",
      "https://www.facebook.com/share/recipe123",
      "Try this recipe this weekend!",
    );

    expect(repo.save).toHaveBeenCalledWith({
      authUserId: "authenticated-user",
      canonicalUrl: "https://www.facebook.com/share/recipe123",
      platform: "Facebook",
      title: "Imported recipe",
      platformApiStatus: "not_attempted",
      sharedText: "Try this recipe this weekend!",
    });
  });

  it("stores shared text separately from the metadata description and bounds titles by Unicode characters", async () => {
    const repo: CaptureRepository = {
      findByCanonicalUrl: vi.fn().mockResolvedValue(null),
      save: vi
        .fn()
        .mockImplementation(async (capture) => ({ captureId: 3, ...capture })),
    };
    const provider: CaptureMetadataProvider = {
      fetch: vi.fn().mockResolvedValue({
        title: "🍲".repeat(50),
        description: "Preview caption",
        authorName: "Chef",
        externalPostId: "post-1",
      }),
    };

    const result = await captureLink(
      repo,
      provider,
      "owner",
      "https://instagram.com/p/1",
      "Shared note",
    );

    expect(result.capture.title).toBe("🍲".repeat(45));
    expect(result.capture.description).toBe("Preview caption");
    expect(result.capture.sharedText).toBe("Shared note");
    expect(result.capture.authorName).toBe("Chef");
    expect(result.capture.externalPostId).toBe("post-1");
  });

  it("rejects oversized shared text instead of truncating it", async () => {
    const repo: CaptureRepository = {
      findByCanonicalUrl: vi.fn().mockResolvedValue(null),
      save: vi.fn(),
    };
    await expect(
      captureLink(
        repo,
        { fetch: vi.fn() },
        "owner",
        "https://instagram.com/p/1",
        "x".repeat(10_001),
      ),
    ).rejects.toThrow("shared_text_too_long");
  });

  it("reports a duplicate found by the atomic save operation", async () => {
    const existing = {
      captureId: 9,
      authUserId: "owner",
      canonicalUrl: "https://instagram.com/p/1",
      platform: "Instagram" as const,
      title: "Existing",
    };
    const repo = {
      findByCanonicalUrl: vi.fn().mockResolvedValue(null),
      save: vi.fn().mockResolvedValue({ duplicate: true, capture: existing }),
    };
    await expect(
      captureLink(
        repo,
        { fetch: vi.fn().mockResolvedValue(null) },
        "owner",
        existing.canonicalUrl,
      ),
    ).resolves.toEqual({ duplicate: true, capture: existing });
  });

  it("preserves metadata description whitespace", async () => {
    const repo = repository();
    await captureLink(
      repo,
      { fetch: vi.fn().mockResolvedValue({ description: "  Caption\n" }) },
      "owner",
      "https://instagram.com/p/1",
    );
    expect(repo.save).toHaveBeenCalledWith(
      expect.objectContaining({ description: "  Caption\n" }),
    );
  });
});
