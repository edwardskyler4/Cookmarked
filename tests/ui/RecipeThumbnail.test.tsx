// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { createThumbnailPreviewCache } from "../../src/data/thumbnailPreviewCache";
import { createRecipeMetadataService } from "../../src/services/recipeMetadataService";
import RecipeThumbnail from "../../src/ui/components/RecipeThumbnail";

afterEach(cleanup);

it("shares an in-flight refresh with the next view of the same thumbnail", async () => {
  const sourceUrl = "https://www.instagram.com/reel/Soup/";
  const saved = "https://scontent.cdninstagram.com/expired.jpg";
  const fresh = "https://scontent.cdninstagram.com/replacement.jpg";
  const metadata = Promise.withResolvers<{
    sourceUrl: string;
    thumbnailUrl: string;
  }>();
  const getMetadata = vi.fn().mockReturnValue(metadata.promise);
  const service = createRecipeMetadataService(
    { getMetadata },
    createThumbnailPreviewCache(),
  );
  const preview = (
    <RecipeThumbnail
      sourceUrl={sourceUrl}
      thumbnailUrl={saved}
      recipeMetadataService={service}
      alt="Soup"
    />
  );
  const first = render(preview);
  fireEvent.error(screen.getByRole("img"));
  first.unmount();

  render(preview);
  fireEvent.error(screen.getByRole("img"));
  await act(async () => metadata.resolve({ sourceUrl, thumbnailUrl: fresh }));

  expect(getMetadata).toHaveBeenCalledOnce();
  expect(screen.getByRole("img").getAttribute("src")).toBe(fresh);
});

it("discards a refreshed image if the browser cannot load it", async () => {
  const sourceUrl = "https://www.instagram.com/reel/Soup/";
  const saved = "https://scontent.cdninstagram.com/expired.jpg";
  const fresh = "https://scontent.cdninstagram.com/replacement.jpg";
  const getMetadata = vi
    .fn()
    .mockResolvedValue({ sourceUrl, thumbnailUrl: fresh });
  const service = createRecipeMetadataService(
    { getMetadata },
    createThumbnailPreviewCache(),
  );
  const preview = (
    <RecipeThumbnail
      sourceUrl={sourceUrl}
      thumbnailUrl={saved}
      recipeMetadataService={service}
      alt="Soup"
    />
  );
  const first = render(preview);
  fireEvent.error(screen.getByRole("img"));
  const replacement = await screen.findByRole("img");
  expect(replacement.getAttribute("src")).toBe(fresh);

  fireEvent.error(replacement);
  first.unmount();
  render(preview);

  expect(screen.getByRole("img").getAttribute("src")).toBe(saved);
});
