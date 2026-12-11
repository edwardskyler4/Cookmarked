// @vitest-environment jsdom
import { fakeRecipeMetadataService } from "../fakes/recipeMetadataService";
import { fakeRecipeService } from "../fakes/recipeService";
import { recipeInput } from "../fakes/recipe";

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../../src/App";
import type { Recipe } from "../../src/domain/models/Recipe";
import type { RecipeReader } from "../../src/domain/repositories/RecipeReader";
import type { TempRecipeRepository } from "../../src/domain/repositories/TempRecipeRepository";

import { fakeAuthService } from "../fakes/authService";
import { createThumbnailPreviewCache } from "../../src/data/thumbnailPreviewCache";
import { createRecipeMetadataService } from "../../src/services/recipeMetadataService";

afterEach(cleanup);

function savedRecipe(recipeId: number, title: string): Recipe {
  return {
    ...recipeInput,
    recipeId,
    title,
    userId: 1,
    mealType: "N/A",
    course: "N/A",
    createdAt: new Date(0),
    updatedAt: new Date(0),
  };
}

async function openRecipeEditor(title: string) {
  fireEvent.click(await screen.findByRole("heading", { name: title }));
  fireEvent.click(screen.getByRole("button", { name: "Edit recipe" }));
}

describe("Cookmarked home", () => {
  it("uses the default recipe image when a thumbnail is missing", async () => {
    render(
      <App
        recipeMetadataService={fakeRecipeMetadataService()}
        authService={fakeAuthService().service}
        recipeReader={{
          list: async () => [
            {
              recipeId: 1,
              userId: 42,
              title: "Recipe without an image",
              mealType: "N/A",
              course: "N/A",
              thumbnailUrl: undefined,
              createdAt: new Date("2026-01-01T00:00:00.000Z"),
              updatedAt: new Date("2026-01-01T00:00:00.000Z"),
            },
            {
              recipeId: 2,
              userId: 42,
              title: "Recipe with an image",
              mealType: "N/A",
              course: "N/A",
              thumbnailUrl: "https://example.com/recipe.jpg",
              createdAt: new Date("2026-01-02T00:00:00.000Z"),
              updatedAt: new Date("2026-01-02T00:00:00.000Z"),
            },
          ],
        }}
        recipeService={fakeRecipeService()}
      />,
    );

    await screen.findByText("Recipe without an image");

    const cards = screen.getAllByRole("article");
    expect(cards[0].querySelector("img")?.getAttribute("src")).toBe(
      "/load-bearing-egg.webp",
    );
    expect(cards[1].querySelector("img")?.getAttribute("src")).toBe(
      "https://example.com/recipe.jpg",
    );
  });

  it("searches recipe titles case-insensitively after normalizing whitespace", async () => {
    render(
      <App
        recipeMetadataService={fakeRecipeMetadataService()}
        authService={fakeAuthService().service}
        recipeReader={{
          list: async () => [
            {
              recipeId: 1,
              userId: 42,
              title: "Chocolate Cake",
              mealType: "N/A",
              course: "Dessert",
              createdAt: new Date("2026-01-01T00:00:00.000Z"),
              updatedAt: new Date("2026-01-01T00:00:00.000Z"),
            },
            {
              recipeId: 2,
              userId: 42,
              title: "Tomato Soup",
              mealType: "N/A",
              course: "N/A",
              createdAt: new Date("2026-01-02T00:00:00.000Z"),
              updatedAt: new Date("2026-01-02T00:00:00.000Z"),
            },
          ],
        }}
        recipeService={fakeRecipeService()}
      />,
    );

    await screen.findByRole("heading", { name: "Chocolate Cake" });
    fireEvent.change(screen.getByRole("searchbox", { name: "Search recipes" }), {
      target: { value: "  chocolate   cake  " },
    });

    expect(screen.getByRole("heading", { name: "Chocolate Cake" })).toBeDefined();
    expect(
      screen.queryByRole("heading", { name: "Tomato Soup" }),
    ).toBeNull();
  });

  it("searches recipe notes and descriptions", async () => {
    render(
      <App
        recipeMetadataService={fakeRecipeMetadataService()}
        authService={fakeAuthService().service}
        recipeReader={{
          list: async () => [
            {
              recipeId: 1,
              userId: 42,
              title: "Sunday Dinner",
              note: "Family favorite",
              mealType: "Dinner",
              course: "Entree",
              createdAt: new Date("2026-01-01T00:00:00.000Z"),
              updatedAt: new Date("2026-01-01T00:00:00.000Z"),
            },
            {
              recipeId: 2,
              userId: 42,
              title: "Weeknight Meal",
              description: "A quick meal for busy evenings",
              mealType: "Dinner",
              course: "Entree",
              createdAt: new Date("2026-01-02T00:00:00.000Z"),
              updatedAt: new Date("2026-01-02T00:00:00.000Z"),
            },
          ],
        }}
        recipeService={fakeRecipeService()}
      />,
    );

    const search = await screen.findByRole("searchbox", {
      name: "Search recipes",
    });
    await screen.findByRole("heading", { name: "Sunday Dinner" });
    fireEvent.change(search, { target: { value: "FAMILY" } });
    expect(screen.getByRole("heading", { name: "Sunday Dinner" })).toBeDefined();
    expect(
      screen.queryByRole("heading", { name: "Weeknight Meal" }),
    ).toBeNull();

    fireEvent.change(search, { target: { value: "  QUICK   MEAL " } });
    expect(screen.getByRole("heading", { name: "Weeknight Meal" })).toBeDefined();
    expect(
      screen.queryByRole("heading", { name: "Sunday Dinner" }),
    ).toBeNull();
  });

  it("filters recipes by meal type and course independently and together", async () => {
    render(
      <App
        recipeMetadataService={fakeRecipeMetadataService()}
        authService={fakeAuthService().service}
        recipeReader={{
          list: async () => [
            {
              recipeId: 1,
              userId: 42,
              title: "Dinner Entree",
              mealType: "Dinner",
              course: "Entree",
              createdAt: new Date("2026-01-01T00:00:00.000Z"),
              updatedAt: new Date("2026-01-01T00:00:00.000Z"),
            },
            {
              recipeId: 2,
              userId: 42,
              title: "Dinner Dessert",
              mealType: "Dinner",
              course: "Dessert",
              createdAt: new Date("2026-01-02T00:00:00.000Z"),
              updatedAt: new Date("2026-01-02T00:00:00.000Z"),
            },
            {
              recipeId: 3,
              userId: 42,
              title: "Breakfast Dessert",
              mealType: "Breakfast",
              course: "Dessert",
              createdAt: new Date("2026-01-03T00:00:00.000Z"),
              updatedAt: new Date("2026-01-03T00:00:00.000Z"),
            },
          ],
        }}
        recipeService={fakeRecipeService()}
      />,
    );

    await screen.findByRole("heading", { name: "Dinner Entree" });
    fireEvent.click(screen.getByRole("button", { name: "Dinner" }));
    expect(screen.getByRole("heading", { name: "Dinner Dessert" })).toBeDefined();
    expect(screen.queryByRole("heading", { name: "Breakfast Dessert" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Dessert" }));
    expect(screen.getByRole("heading", { name: "Dinner Dessert" })).toBeDefined();
    expect(screen.queryByRole("heading", { name: "Dinner Entree" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "All meal types" }));
    expect(screen.getByRole("heading", { name: "Breakfast Dessert" })).toBeDefined();
    expect(screen.queryByRole("heading", { name: "Dinner Entree" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "All courses" }));
    expect(screen.getByRole("heading", { name: "Dinner Entree" })).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Dinner" }));
    fireEvent.click(screen.getByRole("button", { name: "Side" }));
    expect(
      screen.getByText("No recipes match the selected filters."),
    ).toBeDefined();
  });

  it("keeps the submitted recipe in the editor while the library refreshes", async () => {
    const recipe = savedRecipe(1, "Original soup");
    const refresh = Promise.withResolvers<Recipe[]>();
    const list = vi
      .fn()
      .mockResolvedValueOnce([recipe])
      .mockReturnValue(refresh.promise);
    const update = vi.fn().mockResolvedValue({ recipeId: recipe.recipeId });
    render(
      <App
        authService={fakeAuthService().service}
        recipeService={{ ...fakeRecipeService(), update }}
        recipeReader={{ list }}
      />,
    );
    await openRecipeEditor(recipe.title);
    const title = screen.getByLabelText(
      "Recipe Title (Required)",
    ) as HTMLInputElement;
    fireEvent.change(title, { target: { value: "Updated soup" } });
    const save = screen.getByRole("button", { name: "Save" });

    await act(async () => fireEvent.click(save));

    expect(title.value).toBe("Updated soup");
    expect((save as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(save);
    expect(update).toHaveBeenCalledOnce();
    await act(async () =>
      refresh.resolve([{ ...recipe, title: "Updated soup" }]),
    );
    expect(screen.getByRole("heading", { name: "Updated soup" })).toBeTruthy();
  });

  it.each(["Original soup", "Another soup"])(
    "keeps a newer editor session for %s open after the first save finishes",
    async (nextRecipe) => {
      const recipes = [
        savedRecipe(1, "Original soup"),
        savedRecipe(2, "Another soup"),
      ];
      const request = Promise.withResolvers<{ recipeId: number }>();
      const update = vi.fn().mockReturnValue(request.promise);
      render(
        <App
          authService={fakeAuthService().service}
          recipeService={{ ...fakeRecipeService(), update }}
          recipeReader={{ list: async () => recipes }}
        />,
      );
      await openRecipeEditor("Original soup");
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      fireEvent.click(screen.getByRole("button", { name: "Home" }));
      await openRecipeEditor(nextRecipe);
      const title = screen.getByLabelText(
        "Recipe Title (Required)",
      ) as HTMLInputElement;
      fireEvent.change(title, { target: { value: "Work in progress" } });

      await act(async () => request.resolve({ recipeId: 1 }));

      expect(screen.getByLabelText("Recipe Title (Required)")).toBe(title);
      expect(title.value).toBe("Work in progress");
    },
  );

  it("locks a draft's fields while its save is pending", async () => {
    const item = { recipeId: 3, title: "Imported soup" };
    const request = Promise.withResolvers<{ recipeId: number }>();
    render(
      <App
        authService={fakeAuthService().service}
        recipeService={{
          ...fakeRecipeService(),
          saveDraft: () => request.promise,
        }}
        recipeReader={{ list: async () => [] }}
        tempRecipeRepository={{ list: async () => [item], remove: vi.fn() }}
      />,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Add" }));
    fireEvent.click(await screen.findByRole("button", { name: item.title }));
    const title = screen.getByLabelText("Recipe Title (Required)");

    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));

    expect(title.matches(":disabled")).toBe(true);
    await act(async () => request.resolve({ recipeId: item.recipeId }));
    expect(
      screen.getByLabelText("Recipe Title (Required)").matches(":disabled"),
    ).toBe(false);
  });

  it("keeps a saved draft when the inbox refresh fails", async () => {
    const item = { recipeId: 3, title: "Imported soup" };
    const list = vi
      .fn()
      .mockResolvedValueOnce([item])
      .mockRejectedValue(new Error("Refresh failed"));
    const saveDraft = vi.fn().mockResolvedValue({ recipeId: item.recipeId });
    render(
      <App
        authService={fakeAuthService().service}
        recipeService={{ ...fakeRecipeService(), saveDraft }}
        recipeReader={{ list: async () => [] }}
        tempRecipeRepository={{ list, remove: vi.fn() }}
      />,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Add" }));
    fireEvent.click(await screen.findByRole("button", { name: item.title }));
    fireEvent.change(screen.getByLabelText("Recipe Title (Required)"), {
      target: { value: "Saved draft" },
    });

    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Save draft" })),
    );

    expect(
      screen.getByText("Draft saved. Unable to refresh the preview."),
    ).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(
      (screen.getByLabelText("Recipe Title (Required)") as HTMLInputElement)
        .value,
    ).toBe("Saved draft");
    expect(saveDraft).toHaveBeenCalledOnce();
  });

  it("shows a completed recipe's embed while editing its existing fields", async () => {
    const update = vi.fn().mockResolvedValue({ recipeId: 3 });
    const url = "https://www.instagram.com/p/Soup/";
    render(
      <App
        authService={fakeAuthService().service}
        recipeService={{ ...fakeRecipeService(), update }}
        recipeMetadataService={fakeRecipeMetadataService()}
        recipeReader={{
          list: async () => [
            {
              recipeId: 3,
              userId: 5,
              title: "Saved soup",
              mealType: "N/A",
              course: "N/A",
              prepTime: "10 min",
              servings: 1,
              ingredients: "Water",
              instructions: "Boil",
              note: "Use stock",
              url,
              embed: { platform: "Instagram", postUrl: url },
              createdAt: new Date(0),
              updatedAt: new Date(0),
            },
          ],
        }}
      />,
    );
    fireEvent.click(await screen.findByRole("heading", { name: "Saved soup" }));
    expect(screen.getByTitle("Instagram post")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Edit recipe" }));
    expect(screen.getByTitle("Instagram post")).toBeDefined();
    expect((screen.getByLabelText("Notes") as HTMLTextAreaElement).value).toBe(
      "Use stock",
    );
    fireEvent.change(screen.getByLabelText("Source URL"), {
      target: { value: "https://example.com/soup" },
    });
    expect(screen.queryByTitle("Instagram post")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByRole("button", { name: "Edit recipe" });
    expect(update).toHaveBeenCalledWith(
      3,
      expect.objectContaining({
        note: "Use stock",
        url: "https://example.com/soup",
      }),
    );
  });

  it("saves an unfinished draft and reopens its saved source embed from the inbox", async () => {
    const original = "https://www.instagram.com/p/Original/";
    const next = "https://www.instagram.com/p/Replacement/";
    const item = {
      recipeId: 3,
      title: "Imported soup",
      url: original,
      embed: { platform: "Instagram" as const, postUrl: original },
    };
    const draft = {
      title: "Soup draft",
      url: next,
      embed: { platform: "Instagram" as const, postUrl: next },
      servings: null,
      ingredients: "Water",
      instructions: "",
      mealType: "",
      course: "",
      prepTime: "",
      note: "",
      nutritionInfo: "",
    };
    const list = vi.fn().mockResolvedValue([item]);
    const saveDraft = vi.fn(async () => {
      list.mockResolvedValue([{ ...item, draft }]);
      return { recipeId: 3 };
    });
    render(
      <App
        authService={fakeAuthService().service}
        recipeService={{ ...fakeRecipeService(), saveDraft }}
        recipeMetadataService={fakeRecipeMetadataService()}
        recipeReader={{ list: async () => [] }}
        tempRecipeRepository={{ list, remove: vi.fn() }}
      />,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Add" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Imported soup" }),
    );
    fireEvent.change(screen.getByLabelText("Source URL"), {
      target: { value: next },
    });
    fireEvent.change(screen.getByLabelText("Recipe Title (Required)"), {
      target: { value: "Soup draft" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByText("Draft saved");

    expect(saveDraft).toHaveBeenCalledWith(
      3,
      expect.objectContaining({
        url: next,
        title: "Soup draft",
        servings: null,
      }),
    );
    expect(screen.getByTitle("Instagram post").getAttribute("src")).toBe(
      `${next}embed/`,
    );
    expect(
      (screen.getByLabelText("Ingredients (Required)") as HTMLTextAreaElement)
        .value,
    ).toBe("Water");
  });
  it("keeps a pending draft save scoped to its inbox item", async () => {
    const first = { recipeId: 1, title: "First capture" };
    const second = { recipeId: 2, title: "Second capture" };
    const list = vi.fn().mockResolvedValue([first, second]);
    const request = Promise.withResolvers<void>();
    const saveDraft = vi.fn(async (_id, draft) => {
      await request.promise;
      list.mockResolvedValue([{ ...first, draft }, second]);
      return { recipeId: 1 };
    });

    render(
      <App
        authService={fakeAuthService().service}
        recipeService={{ ...fakeRecipeService(), saveDraft }}
        recipeMetadataService={fakeRecipeMetadataService()}
        recipeReader={{ list: async () => [] }}
        tempRecipeRepository={{ list, remove: vi.fn() }}
      />,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Add" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "First capture" }),
    );
    fireEvent.change(screen.getByLabelText("Recipe Title (Required)"), {
      target: { value: "Saved first draft" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    fireEvent.click(screen.getByRole("button", { name: "Second capture" }));
    const secondPending = (
      screen.getByRole("button", { name: "Save draft" }) as HTMLButtonElement
    ).disabled;
    fireEvent.change(screen.getByLabelText("Recipe Title (Required)"), {
      target: { value: "Unsaved second draft" },
    });

    await act(async () => request.resolve());

    expect(
      (screen.getByLabelText("Recipe Title (Required)") as HTMLInputElement)
        .value,
    ).toBe("Unsaved second draft");
    expect(secondPending).toBe(false);
    expect(screen.queryByText("Draft saved")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "First capture" }));
    expect(screen.getByText("Draft saved")).toBeTruthy();
    expect(
      (screen.getByLabelText("Recipe Title (Required)") as HTMLInputElement)
        .value,
    ).toBe("Saved first draft");
  });

  it("resets the source preview when returning to a draft before its save finishes", async () => {
    const url = "https://www.instagram.com/p/Pending/";
    const first = {
      recipeId: 1,
      title: "First capture",
      url,
      embed: { platform: "Instagram" as const, postUrl: url },
    };
    const second = { recipeId: 2, title: "Second capture" };
    const request = Promise.withResolvers<{ recipeId: number }>();
    const saveDraft = vi.fn(() => request.promise);
    render(
      <App
        authService={fakeAuthService().service}
        recipeReader={{ list: async () => [] }}
        recipeService={{ ...fakeRecipeService(), saveDraft }}
        tempRecipeRepository={{
          list: async () => [first, second],
          remove: vi.fn(),
        }}
      />,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Add" }));
    fireEvent.click(await screen.findByRole("button", { name: first.title }));
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    fireEvent.click(screen.getByRole("button", { name: second.title }));
    fireEvent.click(screen.getByRole("button", { name: first.title }));
    expect(
      (screen.getByRole("button", { name: "Save draft" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    fireEvent.change(screen.getByLabelText("Source URL"), {
      target: { value: "https://example.com/other" },
    });
    expect(screen.queryByTitle("Instagram post")).toBeNull();

    await act(async () => request.resolve({ recipeId: first.recipeId }));

    expect(
      (screen.getByLabelText("Source URL") as HTMLInputElement).value,
    ).toBe(url);
    expect(screen.getByTitle("Instagram post")).toBeTruthy();
  });

  it("updates the editor source when switching inbox items", async () => {
    const repo: TempRecipeRepository = {
      list: vi.fn().mockResolvedValue([
        {
          recipeId: 1,
          title: "First",
          url: "https://instagram.com/p/1",
          thumbnailUrl: "https://example.com/one.jpg",
        },
        {
          recipeId: 2,
          title: "Second",
          url: "https://instagram.com/p/2",
          thumbnailUrl: "https://example.com/two.jpg",
        },
      ]),
      remove: vi.fn(),
    };
    render(
      <App
        authService={fakeAuthService().service}
        recipeService={fakeRecipeService()}
        recipeMetadataService={fakeRecipeMetadataService()}
        tempRecipeRepository={repo}
      />,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Add" }));
    fireEvent.click(await screen.findByRole("button", { name: "First" }));
    expect(
      (screen.getByLabelText("Source URL") as HTMLInputElement).value,
    ).toBe("https://instagram.com/p/1");
    fireEvent.change(screen.getByLabelText("Source URL"), {
      target: { value: "https://instagram.com/p/edited" },
    });
    fireEvent.change(screen.getByLabelText("Recipe Title (Required)"), {
      target: { value: "Edited" },
    });
    fireEvent.change(screen.getByLabelText("Thumbnail URL"), {
      target: { value: "https://example.com/edited.jpg" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Second" }));
    expect(
      (screen.getByLabelText("Source URL") as HTMLInputElement).value,
    ).toBe("https://instagram.com/p/2");
    expect(
      (screen.getByLabelText("Recipe Title (Required)") as HTMLInputElement)
        .value,
    ).toBe("Second");
    expect(
      (screen.getByLabelText("Thumbnail URL") as HTMLInputElement).value,
    ).toBe("https://example.com/two.jpg");
  });
  it("captures a pasted URL through the temp recipe repository and refreshes the inbox", async () => {
    let imported: { recipeId: number; title: string } | null = null;
    const tempRecipeRepository: TempRecipeRepository = {
      list: async () => (imported ? [imported] : []),
      remove: async () => {},
      capture: vi.fn(async () => {
        imported = { recipeId: 11, title: "Imported pasta" };
        return {
          recipeId: 11,
          title: "Imported pasta",
          url: "https://www.instagram.com/p/ABC123/",
          sharedFromPlatform: "Instagram",
        };
      }),
    };

    render(
      <App
        authService={fakeAuthService().service}
        recipeReader={{ list: async () => [] }}
        recipeService={fakeRecipeService()}
        tempRecipeRepository={tempRecipeRepository}
      />,
    );

    await screen.findByRole("searchbox");
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await screen.findByText("No imported recipes waiting for review.");
    fireEvent.change(screen.getByLabelText("Recipe URL"), {
      target: { value: "https://www.instagram.com/p/ABC123/#comments" },
    });
    fireEvent.change(screen.getByLabelText("Share text (optional)"), {
      target: { value: "Dinner idea" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Import URL" }));

    expect(tempRecipeRepository.capture).toHaveBeenCalledWith(
      "https://www.instagram.com/p/ABC123/#comments",
      "Dinner idea",
    );
    expect(
      await screen.findByRole("button", { name: "Imported pasta" }),
    ).toBeDefined();
  });

  it("shows a recovered capture preview for an existing draft with the same URL", async () => {
    const url = "https://www.instagram.com/p/Retry/";
    const item = {
      recipeId: 11,
      title: "Imported pasta",
      url,
      draft: { ...recipeInput, title: "Keep draft", url },
    };
    const list = vi.fn().mockResolvedValue([item]);
    const capture = vi.fn(async () => {
      const updated = {
        ...item,
        embed: { platform: "Instagram" as const, postUrl: url },
      };
      list.mockResolvedValue([updated]);
      return { ...updated, duplicate: true };
    });
    render(
      <App
        authService={fakeAuthService().service}
        recipeReader={{ list: async () => [] }}
        recipeService={fakeRecipeService()}
        tempRecipeRepository={{ list, capture, remove: vi.fn() }}
      />,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Add" }));
    fireEvent.click(await screen.findByRole("button", { name: item.title }));
    expect(screen.queryByTitle("Instagram post")).toBeNull();
    expect(
      screen
        .getByRole("link", { name: "Open original post" })
        .getAttribute("href"),
    ).toBe(url);

    fireEvent.change(screen.getByLabelText("Recipe URL"), {
      target: { value: url },
    });
    fireEvent.click(screen.getByRole("button", { name: "Import URL" }));

    expect(await screen.findByTitle("Instagram post")).toBeTruthy();
    expect(
      (screen.getByLabelText("Recipe Title (Required)") as HTMLInputElement)
        .value,
    ).toBe("Keep draft");
  });

  it("accepts a recipe URL from the import inbox hook", async () => {
    const importUrl = vi.fn();
    const consoleLog = vi.spyOn(console, "log").mockImplementation(() => {});
    const tempRecipeRepository: TempRecipeRepository = {
      list: async () => [],
      remove: async () => {},
    };
    render(
      <App
        recipeMetadataService={fakeRecipeMetadataService()}
        authService={fakeAuthService().service}
        recipeReader={{ list: async () => [] }}
        recipeService={fakeRecipeService()}
        tempRecipeRepository={tempRecipeRepository}
        onImportUrl={importUrl}
      />,
    );

    await screen.findByRole("searchbox");
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await screen.findByText("No imported recipes waiting for review.");
    fireEvent.change(screen.getByLabelText("Recipe URL"), {
      target: { value: "  https://example.com/recipe  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Import URL" }));

    expect(importUrl).toHaveBeenCalledWith("https://example.com/recipe");
    expect(consoleLog).not.toHaveBeenCalled();
    consoleLog.mockRestore();
  });

  it("reloads the recipe library after a successful recipe save", async () => {
    let loadCount = 0;
    const recipeReader: RecipeReader = {
      list: async () => {
        loadCount += 1;
        return loadCount === 1
          ? []
          : [
              {
                recipeId: 9,
                userId: 42,
                title: "New recipe",
                mealType: "N/A",
                course: "N/A",
                prepTime: "10 min",
                createdAt: new Date("2026-01-01T00:00:00.000Z"),
                updatedAt: new Date("2026-01-01T00:00:00.000Z"),
              },
            ];
      },
    };
    render(
      <App
        recipeMetadataService={fakeRecipeMetadataService()}
        authService={fakeAuthService().service}
        recipeReader={recipeReader}
        recipeService={fakeRecipeService()}
      />,
    );
    await screen.findByText("No recipes saved yet.");
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    for (const label of [
      "Recipe Title (Required)",
      "Prep Time (Required)",
      "Ingredients (Required)",
      "Directions (Required)",
    ]) {
      fireEvent.change(screen.getByLabelText(label), {
        target: {
          value: label === "Recipe Title (Required)" ? "New recipe" : "details",
        },
      });
    }
    fireEvent.change(screen.getByLabelText("Serving Size (Required)"), {
      target: { value: "4" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("Recipe saved");

    fireEvent.click(screen.getByRole("button", { name: "Home" }));
    expect(
      await screen.findByRole("heading", { name: "New recipe" }),
    ).toBeDefined();
    expect(loadCount).toBe(2);
  });

  it.each([false, true])(
    "resolves a Facebook share link in a library view (editing: %s)",
    async (editing) => {
      const url = "https://www.facebook.com/share/r/Recipe/";
      const resolvedPostUrl = "https://www.facebook.com/reel/123/";
      const recipe: Recipe = {
        ...savedRecipe(7, "Facebook pasta"),
        url,
        embed: { platform: "Facebook", postUrl: url },
      };
      const getMetadata = vi
        .fn()
        .mockResolvedValue({ sourceUrl: url, resolvedPostUrl });
      render(
        <App
          authService={fakeAuthService().service}
          recipeService={{ ...fakeRecipeService(), update: vi.fn() }}
          recipeMetadataService={{ getMetadata }}
          recipeReader={{ list: async () => [recipe] }}
        />,
      );
      if (editing) await openRecipeEditor(recipe.title);
      else
        fireEvent.click(
          await screen.findByRole("heading", { name: recipe.title }),
        );

      const frame = await screen.findByTitle("Facebook post");

      expect(new URL(frame.getAttribute("src")!).searchParams.get("href")).toBe(
        resolvedPostUrl,
      );
    },
  );

  it("refreshes an expired social thumbnail on a library card", async () => {
    const url = "https://www.instagram.com/reel/Pasta/";
    const thumbnailUrl = "https://scontent.cdninstagram.com/expired.jpg";
    const freshUrl = "https://scontent.cdninstagram.com/fresh.jpg";
    const recipe = { ...savedRecipe(7, "Tomato pasta"), url, thumbnailUrl };
    const getMetadata = vi
      .fn()
      .mockResolvedValue({ sourceUrl: url, thumbnailUrl: freshUrl });
    render(
      <App
        authService={fakeAuthService().service}
        recipeService={fakeRecipeService()}
        recipeMetadataService={{ getMetadata }}
        recipeReader={{ list: async () => [recipe] }}
      />,
    );
    const card = (
      await screen.findByRole("heading", { name: recipe.title })
    ).closest("article")!;

    fireEvent.error(card.querySelector("img")!);

    await waitFor(() =>
      expect(card.querySelector("img")?.getAttribute("src")).toBe(freshUrl),
    );
  });

  it("uses the saved thumbnail on a library card", async () => {
    const thumbnailUrl = "https://example.com/pasta.jpg";
    const recipe = { ...savedRecipe(7, "Tomato pasta"), thumbnailUrl };
    render(
      <App
        authService={fakeAuthService().service}
        recipeService={fakeRecipeService()}
        recipeReader={{ list: async () => [recipe] }}
      />,
    );

    const heading = await screen.findByRole("heading", { name: recipe.title });
    const image = heading.closest("article")?.querySelector("img");

    expect(image?.getAttribute("src")).toBe(thumbnailUrl);
  });

  it("reuses a refreshed thumbnail across library, details and editor views", async () => {
    const url = "https://www.instagram.com/reel/Pasta/";
    const thumbnailUrl = "https://scontent.cdninstagram.com/expired.jpg";
    const fresh = "https://scontent.cdninstagram.com/fresh.jpg";
    const recipe = { ...savedRecipe(7, "Tomato pasta"), url, thumbnailUrl };
    const getMetadata = vi
      .fn()
      .mockResolvedValue({ sourceUrl: url, thumbnailUrl: fresh });
    render(
      <App
        authService={fakeAuthService().service}
        recipeService={{ ...fakeRecipeService(), update: vi.fn() }}
        recipeMetadataService={() =>
          createRecipeMetadataService(
            { getMetadata },
            createThumbnailPreviewCache(),
          )
        }
        recipeReader={{ list: async () => [recipe] }}
      />,
    );
    const heading = await screen.findByRole("heading", { name: recipe.title });
    const card = heading.closest("article")!;
    fireEvent.error(card.querySelector("img")!);
    await waitFor(() => expect(card.querySelector("img")?.src).toBe(fresh));

    fireEvent.click(heading);
    expect(
      screen.getByRole("img", { name: "Recipe thumbnail" }).getAttribute("src"),
    ).toBe(fresh);
    fireEvent.click(screen.getByRole("button", { name: "Edit recipe" }));
    expect(
      screen.getByRole("img", { name: "Recipe thumbnail" }).getAttribute("src"),
    ).toBe(fresh);
    const replacement = "https://example.com/edited.jpg";
    fireEvent.change(screen.getByLabelText("Thumbnail URL"), {
      target: { value: replacement },
    });
    expect(
      screen.getByRole("img", { name: "Recipe thumbnail" }).getAttribute("src"),
    ).toBe(replacement);
    fireEvent.click(screen.getByRole("button", { name: "Home" }));
    const returnedCard = (
      await screen.findByRole("heading", { name: recipe.title })
    ).closest("article")!;
    expect(returnedCard.querySelector("img")?.src).toBe(fresh);
    expect(getMetadata).toHaveBeenCalledOnce();
  });

  it("shows the recipe library on startup", async () => {
    const recipeReader: RecipeReader = {
      list: async () => [
        {
          recipeId: 7,
          userId: 42,
          title: "Tomato Pasta",
          mealType: "Dinner",
          course: "Entree",
          prepTime: "20 min",
          createdAt: new Date("2026-01-01T00:00:00.000Z"),
          updatedAt: new Date("2026-01-01T00:00:00.000Z"),
        },
      ],
    };
    render(
      <App
        recipeMetadataService={fakeRecipeMetadataService()}
        authService={fakeAuthService().service}
        recipeReader={recipeReader}
        recipeService={fakeRecipeService()}
      />,
    );
    await screen.findByRole("searchbox");

    expect(screen.getByRole("heading", { name: "Cookmarked" })).toBeDefined();
    expect(screen.getByText("Home / Library")).toBeDefined();
    expect(
      screen.getByRole("searchbox", { name: "Search recipes" }),
    ).toBeDefined();
    expect(
      await screen.findByRole("heading", { name: "Tomato Pasta" }),
    ).toBeDefined();
    const navigation = within(
      screen.getByRole("navigation", { name: "Main navigation" }),
    );
    expect(
      navigation
        .getByRole("button", { name: "Home" })
        .getAttribute("aria-current"),
    ).toBe("page");
    for (const name of ["Planner", "Add", "Settings"]) {
      expect(
        navigation.getByRole("button", { name }).getAttribute("aria-current"),
      ).toBeNull();
    }
  });
});

describe("import conversion", () => {
  it("retries the same atomic conversion after a lost response", async () => {
    const service = fakeRecipeService();
    service.convert
      .mockRejectedValueOnce(new Error("response lost"))
      .mockResolvedValueOnce({ recipeId: 9 });
    const remove = vi.fn();
    render(
      <App
        authService={fakeAuthService().service}
        recipeMetadataService={fakeRecipeMetadataService()}
        recipeService={service}
        recipeReader={{ list: async () => [] }}
        tempRecipeRepository={{
          list: async () => [{ recipeId: 3, title: "Imported soup" }],
          remove,
        }}
      />,
    );
    await screen.findByRole("searchbox");
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Imported soup" }),
    );
    for (const label of [
      "Recipe Title (Required)",
      "Prep Time (Required)",
      "Ingredients (Required)",
      "Directions (Required)",
    ]) {
      fireEvent.change(screen.getByLabelText(label), {
        target: {
          value:
            label === "Recipe Title (Required)" ? "Imported soup" : "details",
        },
      });
    }
    fireEvent.change(screen.getByLabelText("Serving Size (Required)"), {
      target: { value: "4" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("Unable to save recipe. Please try again.");
    expect(
      screen
        .getByLabelText("Recipe Title (Required)")
        .getAttribute("aria-invalid"),
    ).toBeNull();
    expect(
      (screen.getByLabelText("Recipe Title (Required)") as HTMLInputElement)
        .value,
    ).toBe("Imported soup");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("Recipe saved");
    expect(service.convert).toHaveBeenNthCalledWith(
      1,
      3,
      expect.objectContaining({ title: "Imported soup" }),
    );
    expect(service.convert).toHaveBeenNthCalledWith(
      2,
      3,
      expect.objectContaining({ title: "Imported soup" }),
    );
    expect(service.create).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    expect(
      await screen.findByText("No imported recipes waiting for review."),
    ).toBeDefined();
  });
});
