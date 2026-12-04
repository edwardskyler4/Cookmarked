import type { SocialEmbed } from "./SocialEmbed.ts";

export interface RecipeInput {
  title: string;
  prepTime: string;
  servings: number;
  ingredients: string;
  instructions: string;
  mealType: string;
  course: string;
  url: string;
  note: string;
  nutritionInfo: string;
  description: string;
  sharedFromPlatform: string;
  thumbnailUrl: string;
  authorName?: string;
}

export interface RecipeRepository {
  findProfileId(authUserId: string): Promise<number | null>;
  insert(
    recipe: RecipeInput & { userId: number },
  ): Promise<{ recipeId: number }>;
}

export interface RecipeConversionRepository {
  findProfileId(authUserId: string): Promise<number | null>;
  convert(
    tempRecipeId: number,
    recipe: RecipeInput & { userId: number; embed?: SocialEmbed },
  ): Promise<{ recipeId: number }>;
  findEditSource?: RecipeEditRepository["findEditSource"];
}

export type RecipeDraftInput = Omit<RecipeInput, "servings"> & {
  servings: number | null;
};

export interface RecipeSource {
  url: string;
  embed: SocialEmbed | null;
  captureEmbed?: SocialEmbed;
}

export interface RecipeEditRepository {
  findProfileId(authUserId: string): Promise<number | null>;
  findEditSource(
    userId: number,
    recipeId: number,
    temporary: boolean,
  ): Promise<RecipeSource | null>;
  saveEdit(
    recipeId: number,
    temporary: boolean,
    recipe: RecipeDraftInput & { embed: SocialEmbed | null },
  ): Promise<{ recipeId: number }>;
}

export class RecipeError extends Error {
  constructor(
    public readonly code:
      | "invalid_input"
      | "unauthorized"
      | "profile_not_found"
      | "temp_recipe_not_found"
      | "recipe_not_found"
      | "unavailable",
    public readonly field?: string,
  ) {
    super(code);
  }
}
