import { describe, expect, it, vi } from "vitest";
import { userEndpoint } from "../../supabase/functions/_shared/ui/endpoint";
import { handleCapture } from "../../supabase/functions/_shared/ui/captureHandler";
import type {
  CaptureMetadataProvider,
  CaptureRepository,
} from "../../supabase/functions/_shared/domain/Capture";

function createCaptureRequestHandler(config: {
  origins: string[];
  repository: CaptureRepository;
  metadataProvider: CaptureMetadataProvider;
  verifyToken: (token: string) => Promise<string | null>;
}) {
  return (request: Request) =>
    userEndpoint(
      "capture",
      request,
      config.origins,
      async (token) => {
        const userId = await config.verifyToken(token);
        return userId ? { userId, resource: config.repository } : null;
      },
      (context, headers) =>
        handleCapture(
          request,
          context.userId,
          context.resource,
          config.metadataProvider,
          headers,
        ),
    );
}

describe("capture Edge Function entry point", () => {
  it("rejects an oversized request before parsing its JSON", async () => {
    const handler = createCaptureRequestHandler({
      origins: [],
      repository: {} as CaptureRepository,
      metadataProvider: {} as CaptureMetadataProvider,
      verifyToken: vi.fn().mockResolvedValue("owner"),
    });
    const response = await handler(
      new Request("https://example.test/capture", {
        method: "POST",
        headers: { Authorization: "Bearer token" },
        body: JSON.stringify({
          url: "https://instagram.com/p/1",
          sharedText: "x".repeat(100_000),
        }),
      }),
    );
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ code: "payload_too_large" });
  });
  it("authenticates, enriches, and persists a capture in the inbox", async () => {
    const repository: CaptureRepository = {
      findByCanonicalUrl: vi.fn().mockResolvedValue(null),
      save: vi.fn().mockImplementation(async (capture) => ({
        captureId: 4,
        ...capture,
      })),
    };
    const metadataProvider: CaptureMetadataProvider = {
      fetch: vi.fn().mockResolvedValue({ title: "Pasta" }),
    };
    const handler = createCaptureRequestHandler({
      origins: ["http://localhost:5173"],
      repository,
      metadataProvider,
      verifyToken: vi.fn().mockResolvedValue("auth-user-id"),
    });

    const response = await handler(
      new Request("https://example.test/capture", {
        method: "POST",
        headers: {
          Origin: "http://localhost:5173",
          Authorization: "Bearer token",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          url: "https://www.instagram.com/p/ABC123/#comments",
          sharedText: "Dinner idea",
        }),
      }),
    );

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({
      duplicate: false,
      capture: {
        captureId: 4,
        authUserId: "auth-user-id",
        canonicalUrl: "https://www.instagram.com/p/ABC123/",
        platform: "Instagram",
        platformApiStatus: "not_attempted",
        title: "Pasta",
        sharedText: "Dinner idea",
      },
    });
  });

  it("rejects requests without a valid bearer token", async () => {
    const handler = createCaptureRequestHandler({
      origins: [],
      repository: {} as CaptureRepository,
      metadataProvider: {} as CaptureMetadataProvider,
      verifyToken: vi.fn(),
    });

    const response = await handler(
      new Request("https://example.test/capture", { method: "POST" }),
    );

    expect(response.status).toBe(401);
  });

  it("sanitizes database errors in the response", async () => {
    const handler = createCaptureRequestHandler({
      origins: [],
      repository: {
        findByCanonicalUrl: vi
          .fn()
          .mockRejectedValue({ message: "permission denied" }),
        save: vi.fn(),
      },
      metadataProvider: { fetch: vi.fn() },
      verifyToken: vi.fn().mockResolvedValue("auth-user-id"),
    });

    const response = await handler(
      new Request("https://example.test/capture", {
        method: "POST",
        headers: {
          Authorization: "Bearer token",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ url: "https://www.facebook.com/share/p/abc/" }),
      }),
    );

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ code: "unavailable" });
  });
});
