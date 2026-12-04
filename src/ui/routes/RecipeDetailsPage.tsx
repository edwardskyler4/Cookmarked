import type { Recipe } from "../../domain/models/Recipe";
import { socialPostTarget } from "../../../supabase/functions/_shared/domain/SocialEmbed";
import SocialPostEmbed from "../components/SocialPostEmbed";

type RecipeDetailsPageProps = {
  recipe: Recipe;
  onBack: () => void;
  onEdit?: () => void;
};

export default function RecipeDetailsPage({
  recipe,
  onBack,
  onEdit,
}: RecipeDetailsPageProps) {
  const isSocial =
    recipe.url &&
    (socialPostTarget(recipe.url) ||
      ["Facebook", "Instagram", "Pinterest"].includes(
        recipe.sharedFromPlatform ?? "",
      ));
  return (
    <section className="page-panel recipe-details">
      <button type="button" className="filter-chip" onClick={onBack}>
        ← Back to Home
      </button>

      <h2>{recipe.title}</h2>
      <SocialPostEmbed
        sourceUrl={recipe.url}
        embed={recipe.embed}
        linkLabel={isSocial ? "Open original post" : "View Original Recipe"}
      />
      {onEdit && (
        <button type="button" className="filter-chip" onClick={onEdit}>
          Edit recipe
        </button>
      )}

      {recipe.description && <p>{recipe.description}</p>}

      <div className="recipe-details-meta">
        <p>Prep time: {recipe.prepTime || "Not set"}</p>
        <p>Cook time: {recipe.cookTime || "Not set"}</p>
        <p>Servings: {recipe.servings ?? "Not set"}</p>
        <p>Meal type: {recipe.mealType}</p>
        <p>Course: {recipe.course}</p>
      </div>

      <section>
        <h3>Ingredients</h3>
        <p className="recipe-details-text">
          {recipe.ingredients || "No ingredients provided."}
        </p>
      </section>

      <section>
        <h3>Instructions</h3>
        <p className="recipe-details-text">
          {recipe.instructions || "No instructions provided."}
        </p>
      </section>

      {recipe.note && (
        <section>
          <h3>Notes</h3>
          <p className="recipe-details-text">{recipe.note}</p>
        </section>
      )}

      {recipe.nutritionInfo && (
        <section>
          <h3>Nutritional Information</h3>
          <p className="recipe-details-text">{recipe.nutritionInfo}</p>
        </section>
      )}
    </section>
  );
}
