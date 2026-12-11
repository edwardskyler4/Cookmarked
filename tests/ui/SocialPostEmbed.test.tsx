// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import SocialPostEmbed from "../../src/ui/components/SocialPostEmbed";

afterEach(cleanup);

const sourceUrl = "https://instagram.com/reel/First/?igsh=tracking";
const first = {
  platform: "Instagram" as const,
  postUrl: "https://www.instagram.com/reel/First/",
};

describe("social post preview", () => {
  it("renders a verified Facebook photo with the post plugin", () => {
    const url = "https://www.facebook.com/photo?fbid=123";
    render(
      <SocialPostEmbed
        sourceUrl={url}
        embed={{ platform: "Facebook", postUrl: url }}
      />,
    );

    const src = new URL(
      screen.getByTitle("Facebook post").getAttribute("src")!,
    );
    expect(src.origin + src.pathname).toBe(
      "https://www.facebook.com/plugins/post.php",
    );
    expect(src.searchParams.get("href")).toBe(url);
  });

  it.each([
    null,
    { platform: "Facebook", postUrl: "https://www.facebook.com/reel/456/" },
  ] as const)(
    "keeps a Facebook share link without a matching stored embed link-only (%j)",
    async (embed) => {
      const url = "https://www.facebook.com/share/r/ABC/";
      const getMetadata = vi.fn().mockResolvedValue({
        sourceUrl: url,
        resolvedPostUrl: "https://www.facebook.com/reel/123/",
      });

      await act(async () => {
        render(
          <SocialPostEmbed
            sourceUrl={url}
            embed={embed}
            recipeMetadataService={{ getMetadata }}
          />,
        );
      });

      expect(screen.queryByTitle("Facebook post")).toBeNull();
      expect(screen.getByRole("link").getAttribute("href")).toBe(url);
      expect(getMetadata).not.toHaveBeenCalled();
    },
  );

  it("keeps the Instagram frame out of view until the post mounts", () => {
    render(<SocialPostEmbed sourceUrl={sourceUrl} embed={first} />);

    const frame = screen.getByTitle("Instagram post");

    expect(frame.getAttribute("aria-hidden")).toBe("true");
  });

  it("stops showing a blocked Instagram frame after the preview times out", () => {
    vi.useFakeTimers();
    try {
      render(<SocialPostEmbed sourceUrl={sourceUrl} embed={first} />);
      fireEvent.load(screen.getByTitle("Instagram post"));

      act(() => vi.advanceTimersByTime(8_000));

      expect(screen.queryByTitle("Instagram post")).toBeNull();
      expect(screen.getByText("In-app preview unavailable.")).toBeDefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it("can retry a timed-out Instagram preview in place", () => {
    vi.useFakeTimers();
    try {
      render(<SocialPostEmbed sourceUrl={sourceUrl} embed={first} />);
      const originalFrame = screen.getByTitle("Instagram post");
      act(() => vi.advanceTimersByTime(8_000));

      fireEvent.click(screen.getByRole("button", { name: "Retry preview" }));
      const retry = screen.getByTitle("Instagram post") as HTMLIFrameElement;
      expect(retry).not.toBe(originalFrame);
      expect(screen.getByRole("status").textContent).toBe("Loading post…");
      act(() => {
        window.dispatchEvent(
          new MessageEvent("message", {
            origin: "https://www.instagram.com",
            source: retry.contentWindow,
            data: JSON.stringify({ type: "MOUNTED" }),
          }),
        );
        vi.advanceTimersByTime(8_000);
      });
      expect(
        screen.getByTitle("Instagram post").hasAttribute("aria-hidden"),
      ).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps an Instagram frame after it reports that the post mounted", () => {
    vi.useFakeTimers();
    try {
      render(<SocialPostEmbed sourceUrl={sourceUrl} embed={first} />);
      const frame = screen.getByTitle("Instagram post") as HTMLIFrameElement;

      act(() => {
        window.dispatchEvent(
          new MessageEvent("message", {
            origin: "https://www.instagram.com",
            source: frame.contentWindow,
            data: JSON.stringify({ type: "MOUNTED", details: {} }),
          }),
        );
        vi.advanceTimersByTime(8_000);
      });

      expect(screen.getByTitle("Instagram post")).toBe(frame);
      expect(frame.hasAttribute("aria-hidden")).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the original link available during frame loading", () => {
    render(<SocialPostEmbed sourceUrl={sourceUrl} embed={first} />);

    expect(screen.getByTitle("Instagram post").getAttribute("src")).toBe(
      `${first.postUrl}embed/`,
    );
    expect(screen.getByRole("status").textContent).toBe("Loading post…");
    expect(
      screen
        .getByRole("link", { name: "Open original post" })
        .getAttribute("href"),
    ).toBe(sourceUrl);
  });

  it("resets loading when switching between recipes", () => {
    const { rerender } = render(
      <SocialPostEmbed sourceUrl={sourceUrl} embed={first} />,
    );
    fireEvent.load(screen.getByTitle("Instagram post"));
    expect(screen.queryByRole("status")).toBeNull();

    const next = {
      platform: "Facebook" as const,
      postUrl: "https://www.facebook.com/reel/123/",
    };
    rerender(<SocialPostEmbed sourceUrl={next.postUrl} embed={next} />);
    const frameUrl = new URL(
      screen.getByTitle("Facebook post").getAttribute("src")!,
    );
    expect(frameUrl.pathname).toBe("/plugins/video.php");
    expect(frameUrl.searchParams.get("href")).toBe(next.postUrl);
    expect(screen.getByRole("status").textContent).toBe("Loading post…");
  });

  it("keeps the original post link available when the user hides the preview", () => {
    render(<SocialPostEmbed sourceUrl={sourceUrl} embed={first} />);
    expect(screen.getByTitle("Instagram post")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Hide preview" }));

    expect(screen.queryByTitle("Instagram post")).toBeNull();
    const link = screen.getByRole("link", { name: "Open original post" });
    expect(link.getAttribute("href")).toBe(sourceUrl);
    expect(link.getAttribute("target")).toBe("_blank");
  });

  it("can show a hidden preview again", () => {
    render(<SocialPostEmbed sourceUrl={sourceUrl} embed={first} />);
    fireEvent.click(screen.getByRole("button", { name: "Hide preview" }));

    fireEvent.click(screen.getByRole("button", { name: "Show preview" }));

    expect(screen.getByTitle("Instagram post")).toBeDefined();
  });

  it("renders no frame when a stored reference disagrees with its source", () => {
    render(
      <SocialPostEmbed
        sourceUrl={sourceUrl}
        embed={{ ...first, postUrl: "https://www.instagram.com/reel/Other/" }}
      />,
    );

    expect(screen.queryByTitle("Instagram post")).toBeNull();
    expect(
      screen.getByRole("link", { name: "Open original post" }),
    ).toBeDefined();
  });
});
