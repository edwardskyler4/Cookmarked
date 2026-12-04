import { describe, expect, it, vi } from "vitest";
import { convertTempRecipe } from "../../supabase/functions/_shared/services/createRecipe";
import { recipeInput } from "../fakes/recipe";

function repository() {
  return {
    findProfileId: vi.fn().mockResolvedValue(42),
    convert: vi.fn().mockResolvedValue({ recipeId: 7 }),
  };
}

describe("server-side temporary recipe conversion", () => {
  it("passes validated input to one atomic storage operation", async () => {
    const repo = repository();
    await expect(
      convertTempRecipe(repo, "verified-user", 3, {
        ...recipeInput,
        user_id: 99,
      }),
    ).resolves.toEqual({ recipeId: 7 });
    expect(repo.findProfileId).toHaveBeenCalledWith("verified-user");
    expect(repo.convert).toHaveBeenCalledWith(
      3,
      expect.objectContaining({
        userId: 42,
        title: "Soup",
        mealType: "N/A",
        course: "N/A",
      }),
    );
  });

  it("reuses the capture embed when the final source restores a cleared draft URL", async () => {
    const embed = {
      platform: "Instagram" as const,
      postUrl: "https://www.instagram.com/reel/Restored/",
    };
    const repo = {
      ...repository(),
      findEditSource: vi.fn().mockResolvedValue({
        url: "",
        embed: null,
        captureEmbed: embed,
      }),
    };
    const discover = vi.fn().mockResolvedValue({ status: "temporary_failure" });

    await convertTempRecipe(
      repo,
      "verified-user",
      3,
      { ...recipeInput, url: embed.postUrl },
      { discover },
    );

    expect(repo.convert).toHaveBeenCalledWith(
      3,
      expect.objectContaining({ url: embed.postUrl }),
    );
    expect(discover).not.toHaveBeenCalled();
  });

  it("discovers a missing embed when converting with an unchanged URL", async () => {
    const embed = {
      platform: "Instagram" as const,
      postUrl: "https://www.instagram.com/reel/Retry/",
    };
    const repo = {
      ...repository(),
      findEditSource: vi
        .fn()
        .mockResolvedValue({ url: embed.postUrl, embed: null }),
    };
    const discover = vi
      .fn()
      .mockResolvedValue({ status: "available", reference: embed });

    await convertTempRecipe(
      repo,
      "verified-user",
      3,
      { ...recipeInput, url: embed.postUrl },
      { discover },
    );

    expect(repo.convert).toHaveBeenCalledWith(
      3,
      expect.objectContaining({ url: embed.postUrl, embed }),
    );
  });

  it.each([0, -1, 1.5, "3", null, 2147483648])(
    "rejects an invalid temporary recipe ID %s",
    async (tempId) => {
      const repo = repository();
      await expect(
        convertTempRecipe(repo, "verified-user", tempId, recipeInput),
      ).rejects.toMatchObject({ code: "invalid_input", field: "tempRecipeId" });
      expect(repo.convert).not.toHaveBeenCalled();
    },
  );

  it("does not write when the draft is invalid", async () => {
    const repo = repository();
    await expect(
      convertTempRecipe(repo, "verified-user", 3, {
        ...recipeInput,
        title: "",
      }),
    ).rejects.toMatchObject({ code: "invalid_input", field: "title" });
    expect(repo.convert).not.toHaveBeenCalled();
  });

  it("does not write without an owned profile", async () => {
    const repo = repository();
    repo.findProfileId.mockResolvedValue(null);
    await expect(
      convertTempRecipe(repo, "verified-user", 3, recipeInput),
    ).rejects.toMatchObject({ code: "profile_not_found" });
    expect(repo.convert).not.toHaveBeenCalled();
  });
});
