// Browser request contract. Recipe rules are enforced by the Edge Function.
export interface RecipeDraft {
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
  description?: string;
  sharedFromPlatform?: string;
  thumbnailUrl?: string;
  authorName?: string;
}

export type UnfinishedRecipeDraft = Omit<RecipeDraft, "servings"> & {
  servings: number | null;
};

export interface RecipeApiRepository {
  create(recipe: RecipeDraft): Promise<{ recipeId: number }>;
  convert(
    tempRecipeId: number,
    recipe: RecipeDraft,
  ): Promise<{ recipeId: number }>;
  update?(recipeId: number, recipe: RecipeDraft): Promise<{ recipeId: number }>;
  saveDraft?(
    draftId: number,
    recipe: UnfinishedRecipeDraft,
  ): Promise<{ recipeId: number }>;
}

export class RecipeSaveError extends Error {
  constructor(
    public readonly code: string,
    public readonly field?: string,
  ) {
    super(code);
  }
}
