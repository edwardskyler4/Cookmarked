// @vitest-environment jsdom
import { fakeRecipeMetadataService } from "../fakes/recipeMetadataService";
import { fakeRecipeService } from "../fakes/recipeService";

import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../../src/App";
import type { RecipeReader } from "../../src/domain/repositories/RecipeReader";
import type { TempRecipeRepository } from "../../src/domain/repositories/TempRecipeRepository";

import { fakeAuthService } from "../fakes/authService";

afterEach(cleanup);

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
