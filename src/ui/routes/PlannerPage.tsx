import { useState, type Dispatch, type SetStateAction } from "react";
import type { Recipe } from "../../domain/models/Recipe";

type Meal = {
  type: string;
  recipeIds: number[];
};

export type PlannerDay = {
  name: string;
  date: string;
  meals: Meal[];
};

const dayNames = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

function createEmptyDay(name: string, date: string): PlannerDay {
  return {
    name,
    date,
    meals: [
      { type: "Breakfast", recipeIds: [] },
      { type: "Lunch", recipeIds: [] },
      { type: "Dinner", recipeIds: [] },
    ],
  };
}

export default function PlannerPage({
  days,
  setDays,
  recipes,
  recipesLoading,
  recipesError,
  onCreateRecipe,
}: {
  days: PlannerDay[];
  setDays: Dispatch<SetStateAction<PlannerDay[]>>;
  recipes: Recipe[];
  recipesLoading: boolean;
  recipesError: string | null;
  onCreateRecipe: () => void;
}) {
  const [weekOffset, setWeekOffset] = useState(0);
  const [monthOffset, setMonthOffset] = useState(0);
  const [calendarView, setCalendarView] = useState<"weekly" | "monthly">(
    "weekly",
  );

  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [selectedMeal, setSelectedMeal] = useState<string | null>(null);
  const [selectedRecipeId, setSelectedRecipeId] = useState<number | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [recipeToAdd, setRecipeToAdd] = useState<number | null>(null);

  const recipesById = new Map(
    recipes.map((recipe) => [recipe.recipeId, recipe]),
  );
  const titleCounts = new Map<string, number>();
  for (const { title } of recipes) {
    titleCounts.set(title, (titleCounts.get(title) ?? 0) + 1);
  }

  function recipeLabel(recipe: Recipe) {
    return titleCounts.get(recipe.title) === 1
      ? recipe.title
      : `${recipe.title} (#${recipe.recipeId})`;
  }

  function mealRecipes(meal: Meal) {
    return meal.recipeIds
      .map((id) => recipesById.get(id))
      .filter((recipe) => recipe !== undefined);
  }

  const today = new Date();
  const monday = new Date(today);

  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7) + weekOffset * 7);
  monday.setHours(0, 0, 0, 0);

  const weekDays = dayNames.map((name, index) => {
    const date = new Date(monday);
    date.setDate(monday.getDate() + index);

    const dateKey = [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0"),
    ].join("-");

    const savedDay = days.find((day) => day.date === dateKey);

    return savedDay ?? createEmptyDay(name, dateKey);
  });

  const monthStart = new Date(
    today.getFullYear(),
    today.getMonth() + monthOffset,
    1,
  );
  const monthDays = Array.from(
    {
      length: new Date(
        monthStart.getFullYear(),
        monthStart.getMonth() + 1,
        0,
      ).getDate(),
    },
    (_, index) => {
      const date = new Date(
        monthStart.getFullYear(),
        monthStart.getMonth(),
        index + 1,
      );
      const dateKey = [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, "0"),
        String(date.getDate()).padStart(2, "0"),
      ].join("-");
      const name = date.toLocaleDateString("en-US", { weekday: "long" });
      const savedDay = days.find((day) => day.date === dateKey);

      return savedDay ?? createEmptyDay(name, dateKey);
    },
  );

  const displayedDays = calendarView === "weekly" ? weekDays : monthDays;
  const currentDay = displayedDays.find((day) => day.date === selectedDay);
  const currentMeal = currentDay?.meals.find(
    (meal) => meal.type === selectedMeal,
  );
  const currentRecipes = currentMeal ? mealRecipes(currentMeal) : [];
  const detailsRecipe =
    currentRecipes.find((recipe) => recipe.recipeId === selectedRecipeId) ??
    currentRecipes[0];

  function closeDetails() {
    setSelectedDay(null);
    setSelectedMeal(null);
    setSelectedRecipeId(null);
    closePicker();
  }

  function closePicker() {
    setRecipeToAdd(null);
    setPickerOpen(false);
  }

  function assignRecipe() {
    if (
      !currentDay ||
      !selectedMeal ||
      recipeToAdd === null ||
      !recipesById.has(recipeToAdd)
    ) {
      return;
    }

    setDays((currentDays) => {
      const savedDay = currentDays.find((day) => day.date === currentDay.date);
      const dayToUpdate = savedDay ?? currentDay;
      const meal = dayToUpdate.meals.find((meal) => meal.type === selectedMeal);

      if (!meal || meal.recipeIds.includes(recipeToAdd)) {
        return currentDays;
      }

      const updatedDay: PlannerDay = {
        ...dayToUpdate,
        meals: dayToUpdate.meals.map((item) =>
          item === meal
            ? { ...meal, recipeIds: [...meal.recipeIds, recipeToAdd] }
            : item,
        ),
      };

      return [
        ...currentDays.filter((day) => day.date !== currentDay.date),
        updatedDay,
      ];
    });

    setSelectedRecipeId(recipeToAdd);
    closePicker();
  }

  return (
    <section
      className="page-panel planner-page"
      aria-labelledby="planner-heading"
    >
      <h2 id="planner-heading">Planner</h2>

      <div className="calendar-tabs">
        <button
          className={calendarView === "weekly" ? "active" : ""}
          onClick={() => {
            setCalendarView("weekly");
            closeDetails();
          }}
        >
          Weekly
        </button>
        <button
          className={calendarView === "monthly" ? "active" : ""}
          onClick={() => {
            setCalendarView("monthly");
            closeDetails();
          }}
        >
          Monthly
        </button>
      </div>

      {calendarView === "weekly" ? (
        <div className="week-navigation">
          <button onClick={() => setWeekOffset((offset) => offset - 1)}>
            Previous Week
          </button>

          <button onClick={() => setWeekOffset(0)}>This Week</button>

          <button onClick={() => setWeekOffset((offset) => offset + 1)}>
            Next Week
          </button>
        </div>
      ) : (
        <div className="week-navigation">
          <button onClick={() => setMonthOffset((offset) => offset - 1)}>
            Previous Month
          </button>

          <strong>
            {monthStart.toLocaleDateString("en-US", {
              month: "long",
              year: "numeric",
            })}
          </strong>

          <button onClick={() => setMonthOffset(0)}>This Month</button>

          <button onClick={() => setMonthOffset((offset) => offset + 1)}>
            Next Month
          </button>
        </div>
      )}

      {calendarView === "weekly" ? (
        <div className="planner-grid" onClick={closeDetails}>
          {weekDays.map((day) => (
            <div className="planner-day" key={day.date}>
              <h3>
                {day.name}
                <span className="planner-date">
                  {new Date(`${day.date}T12:00:00`).toLocaleDateString(
                    "en-US",
                    { month: "short", day: "numeric" },
                  )}
                </span>
              </h3>
              <div className="planner-meals">
                {day.meals.map((meal) => {
                  const assignedRecipes = mealRecipes(meal);
                  return (
                    <div
                      className="planner-meal"
                      key={meal.type}
                      onClick={(event) => event.stopPropagation()}
                      onDoubleClick={(event) => {
                        event.stopPropagation();
                        setSelectedDay(day.date);
                        setSelectedMeal(meal.type);
                        setSelectedRecipeId(null);
                        closePicker();
                      }}
                    >
                      <strong>{meal.type}</strong>
                      <div className="assigned-recipes">
                        {assignedRecipes.map((recipe) => (
                          <div
                            className="assigned-recipe"
                            key={recipe.recipeId}
                          >
                            {recipe.title}
                          </div>
                        ))}
                      </div>
                      {assignedRecipes.length === 0 && (
                        <p className="empty-meal">Double-click to open</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="monthly-calendar-wrap">
          <div className="monthly-weekdays" aria-hidden="true">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((name) => (
              <div key={name}>{name}</div>
            ))}
          </div>
          <div className="monthly-planner-grid" onClick={closeDetails}>
            {Array.from(
              {
                length: new Date(
                  monthStart.getFullYear(),
                  monthStart.getMonth(),
                  1,
                ).getDay(),
              },
              (_, index) => (
                <div className="monthly-empty-day" key={`empty-${index}`} />
              ),
            )}
            {monthDays.map((day) => {
              const recipeCount = day.meals.reduce(
                (total, meal) => total + mealRecipes(meal).length,
                0,
              );
              return (
                <button
                  type="button"
                  className={`monthly-day-box${selectedDay === day.date ? " selected" : ""}`}
                  key={day.date}
                  onDoubleClick={(event) => {
                    event.stopPropagation();
                    setSelectedDay(day.date);
                    setSelectedMeal(null);
                    setSelectedRecipeId(null);
                    closePicker();
                  }}
                  onClick={(event) => event.stopPropagation()}
                  aria-label={`Double-click to plan meals for ${day.name}, ${day.date}`}
                >
                  <span className="monthly-day-number">
                    {new Date(`${day.date}T12:00:00`).getDate()}
                  </span>
                  {recipeCount > 0 && (
                    <span className="monthly-recipe-count">
                      {recipeCount} planned
                    </span>
                  )}
                  <span className="monthly-day-hint">Double-click to plan</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {calendarView === "monthly" && selectedDay && !selectedMeal && (
        <div
          className="recipe-panel monthly-meal-picker"
          onClick={(event) => event.stopPropagation()}
        >
          <h3>
            Choose a meal —{" "}
            {new Date(`${selectedDay}T12:00:00`).toLocaleDateString("en-US", {
              weekday: "long",
              month: "long",
              day: "numeric",
            })}
          </h3>
          <p>Select which meal you want to plan for this day.</p>
          <div className="recipe-actions">
            {["Breakfast", "Lunch", "Dinner"].map((mealType) => (
              <button
                key={mealType}
                onClick={() => {
                  setSelectedMeal(mealType);
                  setSelectedRecipeId(null);
                  closePicker();
                }}
              >
                {mealType}
              </button>
            ))}
            <button onClick={closeDetails}>Close</button>
          </div>
        </div>
      )}

      {currentMeal && (
        <div
          className="recipe-panel"
          onClick={(event) => event.stopPropagation()}
        >
          <h3>
            {selectedMeal} —{" "}
            {new Date(`${selectedDay}T12:00:00`).toLocaleDateString("en-US", {
              weekday: "long",
              month: "short",
              day: "numeric",
            })}
          </h3>

          {detailsRecipe ? (
            <>
              <label htmlFor="details-recipe">Choose a recipe to view</label>

              <select
                id="details-recipe"
                value={detailsRecipe.recipeId}
                onChange={(event) =>
                  setSelectedRecipeId(Number(event.target.value))
                }
              >
                {currentRecipes.map((recipe) => (
                  <option value={recipe.recipeId} key={recipe.recipeId}>
                    {recipeLabel(recipe)}
                  </option>
                ))}
              </select>

              <h4>{detailsRecipe.title}</h4>

              <p>
                <strong>Prep time:</strong>{" "}
                {detailsRecipe.prepTime || "Not set"}
              </p>

              <h4>Ingredients</h4>
              <p className="recipe-details-text">
                {detailsRecipe.ingredients || "No ingredients provided."}
              </p>
            </>
          ) : (
            <p>No recipes planned for this meal yet.</p>
          )}

          <div className="recipe-actions">
            <button onClick={() => setPickerOpen(true)}>Add Recipe</button>

            <button onClick={closeDetails}>Close Details</button>
          </div>

          {pickerOpen && (
            <div className="recipe-panel">
              <h4>Add a recipe to {selectedMeal}</h4>

              {recipesLoading ? (
                <p role="status">Loading your recipes...</p>
              ) : recipesError ? (
                <p role="alert">{recipesError}</p>
              ) : recipes.length === 0 ? (
                <p>No recipes saved yet.</p>
              ) : (
                <>
                  <label htmlFor="existing-recipe">
                    Choose an existing recipe
                  </label>
                  <select
                    id="existing-recipe"
                    value={recipeToAdd ?? ""}
                    onChange={(event) =>
                      setRecipeToAdd(Number(event.target.value) || null)
                    }
                  >
                    <option value="">Choose a recipe</option>
                    {recipes.map((recipe) => (
                      <option value={recipe.recipeId} key={recipe.recipeId}>
                        {recipeLabel(recipe)}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={assignRecipe}
                    disabled={recipeToAdd === null}
                  >
                    Add to Meal
                  </button>
                </>
              )}

              <button onClick={onCreateRecipe}>Create a recipe</button>
              <button onClick={closePicker}>Cancel</button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
