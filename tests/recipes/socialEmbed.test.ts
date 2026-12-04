import { describe, expect, it } from "vitest";
import { socialPostTarget } from "../../supabase/functions/_shared/domain/SocialEmbed";

describe("socialPostTarget", () => {
  it.each([
    [
      "https://instagram.com/reel/ABC_123/?igsh=tracking#comments",
      "Instagram",
      "video",
      "https://www.instagram.com/reel/ABC_123/",
    ],
    [
      "https://www.instagram.com/p/ABC-123",
      "Instagram",
      "post",
      "https://www.instagram.com/p/ABC-123/",
    ],
    [
      "https://m.facebook.com/share/v/ABC123/?mibextid=tracking",
      "Facebook",
      "video",
      "https://www.facebook.com/share/v/ABC123/",
    ],
    [
      "https://www.facebook.com/photo.php?set=album&fbid=123",
      "Facebook",
      "post",
      "https://www.facebook.com/photo.php?fbid=123",
    ],
    [
      "https://fb.watch/ABC123/",
      "Facebook",
      "video",
      "https://fb.watch/ABC123/",
    ],
  ])(
    "normalizes %s to a public post target",
    (url, platform, kind, postUrl) => {
      expect(socialPostTarget(url)).toEqual({
        reference: { platform, postUrl },
        kind,
      });
    },
  );

  it.each([
    "https://www.instagram.com.evil.test/p/123/",
    "https://user:secret@www.instagram.com/p/123/",
    "https://www.instagram.com:8080/p/123/",
    "https://www.instagram.com/accounts/login/",
    "https://www.facebook.com/l.php?u=https://example.test/",
    "https://www.facebook.com/video.php?v=123&v=456",
    "https://www.facebook.com/photo?fbid=123=456",
    "https://www.facebook.com/photo?fbid=%31%32%33",
    "https://www.instagram.com/accounts/../p/123/",
    "https://www.pinterest.com/pin/123/",
  ])("rejects %s as an embed target", (url) => {
    expect(socialPostTarget(url)).toBeNull();
  });
});
