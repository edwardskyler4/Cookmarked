import {
  RecipeError,
  type RecipeRepository,
  type RecipeConversionRepository,
  type RecipeInput,
  type RecipeDraftInput,
} from "../domain/RecipeRepository.ts";
import {
  type EmbedProvider,
  matchingSocialEmbed,
} from "../domain/SocialEmbed.ts";
import { discoverSocialEmbed } from "./discoverSocialEmbed.ts";

export async function createRecipe(
  source: RecipeRepository,
  authUserId: string,
  input: unknown,
): Promise<{ recipeId: number }> {
  const recipe = validateCompletedRecipe(input);
  const userId = await source.findProfileId(authUserId);
  if (userId === null) throw new RecipeError("profile_not_found");
  return source.insert({ ...recipe, userId });
}

export function validateCompletedRecipe(input: unknown): RecipeInput {
  const draft = validateRecipeDraft(input, true);
  if (draft.servings === null)
    throw new RecipeError("invalid_input", "servings");
  return { ...draft, servings: draft.servings };
}

export function validateRecipeDraft(
  input: unknown,
  complete = false,
): RecipeDraftInput {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new RecipeError("invalid_input");
  const body = input as Record<string, unknown>;
  const text = (field: string, required = false, max?: number): string => {
    const value = body[field] ?? "";
    if (typeof value !== "string")
      throw new RecipeError("invalid_input", field);
    const trimmed = value.trim();
    if ((required && !trimmed) || (max && [...trimmed].length > max))
      throw new RecipeError("invalid_input", field);
    return trimmed;
  };
  const title = text("title", complete, 45);
  const prepTime = text("prepTime", complete, 45);
  if (/[-−]\s*\d/.test(prepTime)) {
    throw new RecipeError("invalid_input", "prepTime");
  }
  const ingredients = text("ingredients", complete);
  const instructions = text("instructions", complete);
  const servings = body.servings ?? null;
  if (
    (complete || servings !== null) &&
    (typeof servings !== "number" ||
      !Number.isInteger(servings) ||
      servings < -2147483648 ||
      servings > 2147483647)
  )
    throw new RecipeError("invalid_input", "servings");
  const mealType = text("mealType") || "N/A";
  const course = text("course") || "N/A";
  if (
    !["Breakfast", "Lunch", "Dinner", "Supper", "Snack", "N/A"].includes(
      mealType,
    )
  )
    throw new RecipeError("invalid_input", "mealType");
  if (
    !["Dessert", "Entree", "Side", "Beverage", "Appetizer", "N/A"].includes(
      course,
    )
  )
    throw new RecipeError("invalid_input", "course");

  let thumbnailUrl = text("thumbnailUrl");

  if (thumbnailUrl) {
    try {
      const parsedThumbnailUrl = new URL(thumbnailUrl);
      if (/\s/u.test(thumbnailUrl)) thumbnailUrl = parsedThumbnailUrl.href;

      if (
        !["http:", "https:"].includes(parsedThumbnailUrl.protocol) ||
        !parsedThumbnailUrl.hostname
      ) {
        throw new Error();
      }
    } catch {
      throw new RecipeError("invalid_input", "thumbnailUrl");
    }
  }

  const url = text("url");
  let normalizedUrl = url;
  if (url) {
    const scheme = url.match(/^https?:\/\//i);
    const singleSlashScheme = url.match(/^https?:\/(?!\/)/i);
    normalizedUrl = scheme
      ? url
      : singleSlashScheme
        ? `https://${url.slice(singleSlashScheme[0].length)}`
        : `https://${url}`;
    try {
      const parsedUrl = new URL(normalizedUrl);
      const hostname = parsedUrl.hostname;
      if (/\s/u.test(normalizedUrl)) normalizedUrl = parsedUrl.href;
      if (
        !/^https?:\/\/[^/\s]/i.test(normalizedUrl) ||
        !/\.[^.]+$/.test(hostname)
      )
        throw new Error();
    } catch {
      throw new RecipeError("invalid_input", "url");
    }
  }
  return {
    title,
    prepTime,
    servings,
    ingredients,
    instructions,
    mealType,
    course,
    url: normalizedUrl,
    note: text("note"),
    nutritionInfo: text("nutritionInfo"),
    description: text("description"),
    sharedFromPlatform: text("sharedFromPlatform"),
    thumbnailUrl,
    ...(text("authorName") ? { authorName: text("authorName") } : {}),
  };
}

export function recipeId(value: unknown, field: string): number {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > 2147483647
  ) {
    throw new RecipeError("invalid_input", field);
  }
  return value;
}

export async function convertTempRecipe(
  repository: RecipeConversionRepository,
  authUserId: string,
  tempRecipeId: unknown,
  input: unknown,
  provider?: EmbedProvider,
): Promise<{ recipeId: number }> {
  const id = recipeId(tempRecipeId, "tempRecipeId");
  // Reuse the save validation and profile ownership resolution. The repository
  // commits both writes and records the result as one idempotent transaction.
  return createRecipe(
    {
      findProfileId: (id) => repository.findProfileId(id),
      insert: async (recipe) => {
        const current =
          provider &&
          (await repository.findEditSource?.(recipe.userId, id, true));
        const embed =
          current &&
          !matchingSocialEmbed(current.embed, recipe.url) &&
          !matchingSocialEmbed(current.captureEmbed, recipe.url)
            ? await discoverSocialEmbed(provider, recipe.url)
            : undefined;
        return repository.convert(id, {
          ...recipe,
          ...(embed ? { embed } : {}),
        });
      },
    },
    authUserId,
    input,
  );
}
