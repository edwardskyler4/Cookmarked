// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../../src/App";
import type { Recipe } from "../../src/domain/models/Recipe";
import type { RecipeReader } from "../../src/domain/repositories/RecipeReader";
import { fakeAuthService, signedInUser } from "../fakes/authService";
import { fakeRecipeMetadataService } from "../fakes/recipeMetadataService";
import { fakeRecipeService } from "../fakes/recipeService";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 5, 12));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const savedRecipe: Recipe = {
  recipeId: 19,
  userId: 42,
  title: "Tomato Pasta",
  mealType: "Dinner",
  course: "Entree",
  prepTime: "20 min",
  ingredients: "Tomatoes\nPasta",
  createdAt: new Date(0),
  updatedAt: new Date(0),
};

function renderApp(
  recipeReader?: RecipeReader,
  authService = fakeAuthService().service,
) {
  const props = {
    authService,
    recipeMetadataService: fakeRecipeMetadataService(),
    recipeService: fakeRecipeService(),
  };
  const view = render(<App {...props} recipeReader={recipeReader} />);
  return {
    reloadLibrary(reader: RecipeReader) {
      view.rerender(<App {...props} recipeReader={reader} />);
    },
  };
}

async function openPlanner(recipeReader?: RecipeReader) {
  renderApp(recipeReader);
  await visitPlanner();
}

async function visitPlanner() {
  fireEvent.click(await screen.findByRole("button", { name: "Planner" }));
}

function openBreakfast() {
  fireEvent.doubleClick(
    screen.getAllByText("Breakfast", { selector: "strong" })[0],
  );
}

function openRecipePicker() {
  fireEvent.click(screen.getByRole("button", { name: "Add Recipe" }));
}

function assignRecipe(recipeId: number) {
  openRecipePicker();
  const picker = screen.getByLabelText<HTMLSelectElement>(
    "Choose an existing recipe",
  );
  expect(Array.from(picker.options, (option) => option.value)).toContain(
    String(recipeId),
  );
  fireEvent.change(picker, {
    target: { value: String(recipeId) },
  });
  fireEvent.click(screen.getByRole("button", { name: "Add to Meal" }));
}

function requestDeleteFromHome(title: string) {
  vi.spyOn(window, "confirm").mockReturnValue(true);
  fireEvent.click(
    screen.getByRole("button", {
      name: `More options for ${title}`,
      expanded: false,
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Delete recipe" }));
}

describe("Planner", () => {
  it("omits the library delete action on the calendar", async () => {
    await openPlanner();

    expect(screen.queryByRole("button", { name: "Delete Recipe" })).toBeNull();
  });

  it("omits the library delete action in an open meal", async () => {
    await openPlanner();
    openBreakfast();

    expect(screen.queryByRole("button", { name: "Delete Recipe" })).toBeNull();
  });

  it.each(["weekly", "monthly"])(
    "assigns a saved recipe in the %s view",
    async (view) => {
      await openPlanner({ list: async () => [savedRecipe] });
      if (view === "weekly") {
        openBreakfast();
      } else {
        fireEvent.click(screen.getByRole("button", { name: "Monthly" }));
        fireEvent.doubleClick(
          screen.getAllByRole("button", {
            name: /Double-click to plan meals for/,
          })[0],
        );
        fireEvent.click(screen.getByRole("button", { name: "Breakfast" }));
      }

      assignRecipe(savedRecipe.recipeId);

      expect(
        screen.getByRole("heading", { name: savedRecipe.title }),
      ).toBeDefined();
      expect(screen.getByText("20 min", { exact: false })).toBeDefined();
      expect(
        screen.getByText("Tomatoes Pasta", { exact: false }),
      ).toBeDefined();
    },
  );

  it("assigns different recipes that share a title to the same meal", async () => {
    const otherRecipe = { ...savedRecipe, recipeId: 20, ingredients: "Olives" };
    await openPlanner({ list: async () => [savedRecipe, otherRecipe] });
    openBreakfast();

    assignRecipe(savedRecipe.recipeId);
    assignRecipe(otherRecipe.recipeId);

    const details = within(screen.getByLabelText("Choose a recipe to view"));
    const options = details.getAllByRole<HTMLOptionElement>("option");
    expect(options.map((option) => option.value)).toEqual(["19", "20"]);
    expect(new Set(options.map((option) => option.textContent)).size).toBe(2);
    expect(screen.getByText("Olives")).toBeDefined();
  });

  it("shows loading while the recipe library is pending", async () => {
    const library = Promise.withResolvers<Recipe[]>();
    await openPlanner({ list: () => library.promise });
    openBreakfast();
    openRecipePicker();

    expect(screen.getByRole("status").textContent).toContain(
      "Loading your recipes",
    );
    await act(async () => library.resolve([]));
  });

  it("explains when the recipe library is empty", async () => {
    await openPlanner({ list: async () => [] });
    openBreakfast();
    openRecipePicker();

    expect(await screen.findByText("No recipes saved yet.")).toBeDefined();
  });

  it("shows an error when the recipe library cannot load", async () => {
    await openPlanner({ list: () => Promise.reject(new Error("Unavailable")) });
    openBreakfast();
    openRecipePicker();

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Unable to load your recipes.",
    );
  });

  it("opens the shared Add page for recipe creation", async () => {
    await openPlanner({ list: async () => [] });
    openBreakfast();
    openRecipePicker();

    fireEvent.click(screen.getByRole("button", { name: "Create a recipe" }));

    expect(screen.getByLabelText("Recipe Title (Required)")).toBeDefined();
  });

  it("keeps the meal planned after visiting the Add page", async () => {
    await openPlanner({ list: async () => [savedRecipe] });
    openBreakfast();
    assignRecipe(savedRecipe.recipeId);

    openRecipePicker();
    fireEvent.click(screen.getByRole("button", { name: "Create a recipe" }));
    fireEvent.click(screen.getByRole("button", { name: "Planner" }));
    openBreakfast();

    expect(
      screen.getByRole("heading", { name: savedRecipe.title }),
    ).toBeDefined();
  });

  it("drops a recipe from the picker after a successful Home deletion", async () => {
    const remainingRecipe = { ...savedRecipe, recipeId: 20, title: "Salad" };
    const remove = vi.fn().mockResolvedValue(undefined);
    renderApp({
      list: async () => [savedRecipe, remainingRecipe],
      delete: remove,
    });
    await screen.findByRole("heading", { name: savedRecipe.title });

    requestDeleteFromHome(savedRecipe.title);
    await waitFor(() =>
      expect(
        screen.queryByRole("heading", { name: savedRecipe.title }),
      ).toBeNull(),
    );
    expect(remove).toHaveBeenCalledWith(savedRecipe.recipeId);

    fireEvent.click(screen.getByRole("button", { name: "Planner" }));
    openBreakfast();
    openRecipePicker();
    expect(
      screen.getByRole("option", { name: remainingRecipe.title }),
    ).toBeDefined();
    expect(
      screen.queryByRole("option", { name: savedRecipe.title }),
    ).toBeNull();
  });
});

describe("Planner account state", () => {
  const otherUser = { id: "other-uuid", username: "other-user" };
  const otherRecipe = { ...savedRecipe, recipeId: 20, title: "Salad" };

  it("restores a planned meal after signing out and back in", async () => {
    await openPlanner({ list: async () => [savedRecipe] });
    openBreakfast();
    assignRecipe(savedRecipe.recipeId);

    fireEvent.click(screen.getByRole("button", { name: "Log out" }));
    await screen.findByRole("heading", { name: "Login" });
    fireEvent.change(screen.getByLabelText("Username"), {
      target: { value: signedInUser.username },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "Password123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Log in" }));
    await visitPlanner();

    expect(await screen.findByText(savedRecipe.title)).toBeDefined();
  });

  it("restores a planned meal after session loss", async () => {
    const { service, emit } = fakeAuthService();
    renderApp({ list: async () => [savedRecipe] }, service);
    await visitPlanner();
    openBreakfast();
    assignRecipe(savedRecipe.recipeId);

    act(() => emit(null));
    await screen.findByRole("heading", { name: "Login" });
    act(() => emit(signedInUser));
    await visitPlanner();

    expect(await screen.findByText(savedRecipe.title)).toBeDefined();
  });

  it("keeps separate plans when switching accounts", async () => {
    const { service, emit } = fakeAuthService();
    renderApp({ list: async () => [savedRecipe, otherRecipe] }, service);
    await visitPlanner();
    openBreakfast();
    assignRecipe(savedRecipe.recipeId);

    act(() => emit(otherUser));
    await screen.findByRole("heading", { name: savedRecipe.title });
    await visitPlanner();
    expect(screen.queryByText(savedRecipe.title)).toBeNull();
    openBreakfast();
    assignRecipe(otherRecipe.recipeId);

    act(() => emit(signedInUser));
    await visitPlanner();
    expect(await screen.findByText(savedRecipe.title)).toBeDefined();
    expect(screen.queryByText(otherRecipe.title)).toBeNull();

    act(() => emit(otherUser));
    await visitPlanner();
    expect(await screen.findByText(otherRecipe.title)).toBeDefined();
  });

  it("cleans up the original account when a pending deletion finishes", async () => {
    const { service, emit } = fakeAuthService();
    const deletion = Promise.withResolvers<void>();
    renderApp(
      {
        list: async () => [savedRecipe, otherRecipe],
        delete: () => deletion.promise,
      },
      service,
    );
    await visitPlanner();
    openBreakfast();
    assignRecipe(savedRecipe.recipeId);
    assignRecipe(otherRecipe.recipeId);
    fireEvent.click(screen.getByRole("button", { name: "Home" }));
    requestDeleteFromHome(savedRecipe.title);

    act(() => emit(otherUser));
    await visitPlanner();
    openBreakfast();
    assignRecipe(savedRecipe.recipeId);
    await act(async () => deletion.resolve());
    expect(
      screen.getByRole("heading", { name: savedRecipe.title }),
    ).toBeDefined();

    act(() => emit(signedInUser));
    await visitPlanner();
    expect(await screen.findByText(otherRecipe.title)).toBeDefined();
    expect(screen.queryByText(savedRecipe.title)).toBeNull();
  });
});

describe("Home recipe deletion", () => {
  it("removes a deleted recipe from every planned slot", async () => {
    const otherRecipe = { ...savedRecipe, recipeId: 20, title: "Salad" };
    const { reloadLibrary } = renderApp({
      list: async () => [savedRecipe, otherRecipe],
      delete: async () => {},
    });
    await screen.findByRole("heading", { name: savedRecipe.title });
    fireEvent.click(screen.getByRole("button", { name: "Planner" }));
    openBreakfast();
    assignRecipe(savedRecipe.recipeId);
    assignRecipe(otherRecipe.recipeId);
    fireEvent.click(screen.getByRole("button", { name: "Next Week" }));
    openBreakfast();
    assignRecipe(savedRecipe.recipeId);

    fireEvent.click(screen.getByRole("button", { name: "Home" }));
    requestDeleteFromHome(savedRecipe.title);
    await waitFor(() =>
      expect(
        screen.queryByRole("heading", { name: savedRecipe.title }),
      ).toBeNull(),
    );

    const replacement = { ...savedRecipe, title: "Fresh Pasta" };
    reloadLibrary({ list: async () => [replacement, otherRecipe] });
    await screen.findByRole("heading", { name: replacement.title });
    fireEvent.click(screen.getByRole("button", { name: "Planner" }));

    expect(screen.queryByText(replacement.title)).toBeNull();
    expect(screen.getByText(otherRecipe.title)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Next Week" }));
    expect(screen.queryByText(replacement.title)).toBeNull();
  });

  it("keeps a planned recipe assigned when deletion fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await openPlanner({
      list: async () => [savedRecipe],
      delete: () => Promise.reject(new Error("Unavailable")),
    });
    openBreakfast();
    assignRecipe(savedRecipe.recipeId);

    fireEvent.click(screen.getByRole("button", { name: "Home" }));
    requestDeleteFromHome(savedRecipe.title);
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: "Planner" }));

    expect(screen.getByText(savedRecipe.title)).toBeDefined();
  });

  it("keeps the recipe visible when deletion fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    renderApp({
      list: async () => [savedRecipe],
      delete: () => Promise.reject(new Error("Unavailable")),
    });
    await screen.findByRole("heading", { name: savedRecipe.title });

    requestDeleteFromHome(savedRecipe.title);

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Unable to delete this recipe.",
    );
    expect(
      screen.getByRole("heading", { name: savedRecipe.title }),
    ).toBeDefined();
  });
});
