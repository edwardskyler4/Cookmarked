import { describe, expect, it, vi } from "vitest";
import { editRecipe } from "../../supabase/functions/_shared/services/editRecipe";

const embed = {
  platform: "Instagram" as const,
  postUrl: "https://www.instagram.com/reel/One/",
};
const nextEmbed = {
  platform: "Instagram" as const,
  postUrl: "https://www.instagram.com/p/Two/",
};
const input = {
  title: "Soup",
  prepTime: "5 min",
  servings: 2,
  ingredients: "Water",
  instructions: "Boil",
  url: embed.postUrl,
};

function setup() {
  return {
    repository: {
      findProfileId: vi.fn().mockResolvedValue(42),
      findEditSource: vi.fn().mockResolvedValue({ url: embed.postUrl, embed }),
      saveEdit: vi.fn().mockResolvedValue({ recipeId: 3 }),
    },
    discover: vi
      .fn()
      .mockResolvedValue({ status: "available", reference: nextEmbed }),
  };
}

describe("recipe edits", () => {
  it("preserves the stored embed for an unchanged source", async () => {
    const { repository, discover } = setup();
    await editRecipe(repository, "owner", 3, false, input, { discover });

    expect(repository.findEditSource).toHaveBeenCalledWith(42, 3, false);
    expect(repository.saveEdit).toHaveBeenCalledWith(
      3,
      false,
      expect.objectContaining({ embed }),
    );
    expect(discover).not.toHaveBeenCalled();
  });

  it("replaces the embed after changing the source of a completed recipe", async () => {
    const { repository, discover } = setup();
    await editRecipe(
      repository,
      "owner",
      3,
      false,
      { ...input, url: nextEmbed.postUrl },
      { discover },
    );

    expect(repository.saveEdit).toHaveBeenCalledWith(
      3,
      false,
      expect.objectContaining({ embed: nextEmbed }),
    );
  });

  it("clears a previous embed when lookup for the replacement fails", async () => {
    const { repository, discover } = setup();
    discover.mockResolvedValue({ status: "temporary_failure" });
    await editRecipe(
      repository,
      "owner",
      3,
      false,
      { ...input, url: nextEmbed.postUrl },
      { discover },
    );

    expect(repository.saveEdit).toHaveBeenCalledWith(
      3,
      false,
      expect.objectContaining({ url: nextEmbed.postUrl, embed: null }),
    );
  });

  it("saves unfinished drafts with blank required fields", async () => {
    const { repository, discover } = setup();
    await editRecipe(
      repository,
      "owner",
      3,
      true,
      { ingredients: "Flour" },
      { discover },
    );

    expect(repository.saveEdit).toHaveBeenCalledWith(
      3,
      true,
      expect.objectContaining({
        title: "",
        prepTime: "",
        ingredients: "Flour",
        servings: null,
      }),
    );
  });

  it.each([
    ["a draft", true],
    ["a completed recipe", false],
  ])(
    "rejects negative prep time when editing %s",
    async (_label, temporary) => {
      const { repository } = setup();

      await expect(
        editRecipe(repository, "owner", 3, temporary, {
          ...input,
          prepTime: "-5 min",
        }),
      ).rejects.toMatchObject({ code: "invalid_input", field: "prepTime" });
      expect(repository.saveEdit).not.toHaveBeenCalled();
    },
  );

  it("discovers a missing embed when saving a draft with an unchanged URL", async () => {
    const { repository, discover } = setup();
    repository.findEditSource.mockResolvedValue({
      url: embed.postUrl,
      embed: null,
    });
    discover.mockResolvedValue({ status: "available", reference: embed });

    await editRecipe(repository, "owner", 3, true, input, { discover });

    expect(repository.saveEdit).toHaveBeenCalledWith(
      3,
      true,
      expect.objectContaining({ url: embed.postUrl, embed }),
    );
  });

  it("requires completed edits to contain the fields required for a completed recipe", async () => {
    const { repository } = setup();
    await expect(
      editRecipe(repository, "owner", 3, false, {}),
    ).rejects.toMatchObject({ code: "invalid_input", field: "title" });
    expect(repository.saveEdit).not.toHaveBeenCalled();
  });

  it("does not resolve a source for a missing or unowned draft", async () => {
    const { repository, discover } = setup();
    repository.findEditSource.mockResolvedValue(null);
    await expect(
      editRecipe(repository, "owner", 3, true, input, { discover }),
    ).rejects.toMatchObject({ code: "temp_recipe_not_found" });
    expect(discover).not.toHaveBeenCalled();
  });
});
