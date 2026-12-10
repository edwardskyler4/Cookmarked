// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import SocialPostEmbed from "../../src/ui/components/SocialPostEmbed";

afterEach(cleanup);

const sourceUrl = "https://instagram.com/reel/First/?igsh=tracking";
const first = {
  platform: "Instagram" as const,
  postUrl: "https://www.instagram.com/reel/First/",
};

describe("social post preview", () => {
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
