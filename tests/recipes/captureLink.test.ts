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
