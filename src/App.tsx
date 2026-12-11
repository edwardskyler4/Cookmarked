import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import PlannerPage, { type PlannerDay } from "./ui/routes/PlannerPage";
import ImportPage from "./ui/routes/ImportPage";
import SettingsPage from "./ui/routes/SettingsPage";
import LoginPage from "./ui/routes/LoginPage";
import "./App.css";
import type { RecipeService } from "./services/recipeService";
import type { AuthService } from "./services/authService";
import type { AuthUser } from "./domain/models/AuthUser";
import type { Course, MealType, Recipe } from "./domain/models/Recipe";
import type { RecipeReader } from "./domain/repositories/RecipeReader";
import { listRecipes } from "./services/listRecipes";
import type { ProfileService } from "./services/profileService";
import type { TempRecipe } from "./domain/models/TempRecipe";
import type { TempRecipeRepository } from "./domain/repositories/TempRecipeRepository";
import { convertTempRecipe } from "./services/convertTempRecipe";
import type { RecipeMetadataService } from "./services/recipeMetadataService";
import RecipeDetailsPage from "./ui/routes/RecipeDetailsPage";
import RecipeThumbnail from "./ui/components/RecipeThumbnail";

import type { ShareTargetService } from "./services/shareTargetService";
import { captureLink } from "./services/captureService";
import type { SharedLink } from "./domain/models/SharedLink";

const mealTypeFilters: MealType[] = [
  "Breakfast",
  "Lunch",
  "Dinner",
  "Supper",
  "Snack",
];
const courseFilters: Course[] = [
  "Dessert",
  "Entree",
  "Side",
  "Beverage",
  "Appetizer",
];
const defaultRecipeImage = "/load-bearing-egg.webp";

function normalizeSearchText(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

const pageLabels = {
  home: "Home / Library",
  planner: "Planner",
  add: "Add",
  settings: "Settings",
};
type Page = keyof typeof pageLabels;
const navigation = [
  ["home", "Home"],
  ["planner", "Planner"],
  ["add", "Add"],
  ["settings", "Settings"],
] as const;

function captureErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.endsWith("shared_text_too_long"))
    return "Share text is too long. Use 10,000 characters or fewer.";
  if (error instanceof Error && error.message.endsWith("description_too_long"))
    return "The post preview is too long to import.";
  if (error instanceof Error && error.message.endsWith("payload_too_large"))
    return "The shared content is too large to import.";
  return "Unable to import that link. Check the URL and try again.";
}

function SearchIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="search-icon">
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m16 16 4.5 4.5" />
    </svg>
  );
}

function NavigationIcon({ type }: { type: Page }) {
  if (type === "home")
    return (
      <span aria-hidden="true" className="nav-symbol">
        ⌂
      </span>
    );
  if (type === "planner")
    return (
      <span aria-hidden="true" className="nav-symbol">
        □
      </span>
    );
  if (type === "add")
    return (
      <span aria-hidden="true" className="nav-symbol">
        ↓
      </span>
    );
  return (
    <span aria-hidden="true" className="nav-symbol">
      ⚙
    </span>
  );
}

function SignedInApp({
  user,
  onLogout,
  onSavePassword,
  pending,
  darkMode,
  onSaveDarkMode,
  profileService,
  recipeService,
  recipeMetadataService: metadataService,
  recipeReader,
  plannerDays,
  setPlannerDays,
  tempRecipeRepository,
  onImportUrl,
  pendingShare,
  onShareHandled,
}: {
  recipeService: RecipeService;
  recipeMetadataService: RecipeMetadataService | (() => RecipeMetadataService);
  profileService?: ProfileService;
  user: AuthUser;
  onLogout: () => void;
  onSavePassword: (password: string) => Promise<void>;
  pending: boolean;
  darkMode: boolean;
  onSaveDarkMode: (darkMode: boolean) => void;
  recipeReader: RecipeReader;
  plannerDays: PlannerDay[];
  setPlannerDays: Dispatch<SetStateAction<PlannerDay[]>>;
  tempRecipeRepository?: TempRecipeRepository;
  onImportUrl?: (url: string) => void | Promise<void>;
  pendingShare?: SharedLink | null;
  onShareHandled?: () => void;
}) {
  const recipeMetadataService = useMemo(
    () =>
      typeof metadataService === "function"
        ? metadataService()
        : metadataService,
    [metadataService],
  );
  const [page, setPage] = useState<Page>(
    pendingShare && tempRecipeRepository?.capture ? "add" : "home",
  );
  const [selectedRecipeId, setSelectedRecipeId] = useState<number | null>(null);
  const [editSession, setEditSession] = useState<{ recipeId: number } | null>(
    null,
  );

  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [selectedMealType, setSelectedMealType] = useState<MealType | null>(
    null,
  );
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const selectedRecipe =
    recipes.find((recipe) => recipe.recipeId === selectedRecipeId) ?? null;
  const [recipesLoading, setRecipesLoading] = useState(true);
  const [recipesError, setRecipesError] = useState<string | null>(null);
  const [tempRecipes, setTempRecipes] = useState<TempRecipe[]>([]);
  const [importPending, setImportPending] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const shareRequest = useRef<Promise<
    TempRecipe & { duplicate?: boolean }
  > | null>(null);
  const [selectedTempRecipeId, setSelectedTempRecipeId] = useState<
    number | null
  >(null);
  const selectedTempRecipe = tempRecipes.find(
    (item) => item.recipeId === selectedTempRecipeId,
  );
  const updateRecipe = recipeService.update;
  const saveDraft = recipeService.saveDraft;
  const [openRecipeMenuId, setOpenRecipeMenuId] = useState<number | null>(null);
  const [deletingRecipeId, setDeletingRecipeId] = useState<number | null>(null);

  const [deleteError, setDeleteError] = useState<string | null>(null);
  useEffect(() => {
    if (openRecipeMenuId === null) {
      return;
    }

    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target;

      if (
        target instanceof Element &&
        !target.closest(".recipe-menu-container")
      ) {
        setOpenRecipeMenuId(null);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);

    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
    };
  }, [openRecipeMenuId]);
  const normalizedSearchQuery = normalizeSearchText(searchQuery);
  const filteredRecipes = recipes.filter((recipe) => {
    const matchesFilter =
      (selectedMealType === null || recipe.mealType === selectedMealType) &&
      (selectedCourse === null || recipe.course === selectedCourse);

    if (!matchesFilter || !normalizedSearchQuery) return matchesFilter;

    return [recipe.title, recipe.note, recipe.description].some((value) =>
      normalizeSearchText(value ?? "").includes(normalizedSearchQuery),
    );
  });

  const reloadRecipes = useCallback(async () => {
    setRecipesLoading(true);
    setRecipesError(null);
    try {
      setRecipes(await listRecipes(recipeReader));
    } catch {
      setRecipesError("Unable to load your recipes.");
    } finally {
      setRecipesLoading(false);
    }
  }, [recipeReader]);

  async function handleDeleteRecipe(recipe: Recipe) {
    const confirmed = window.confirm(
      `Are you sure you want to delete "${recipe.title}"? This cannot be undone.`,
    );

    if (!confirmed) {
      return;
    }

    setOpenRecipeMenuId(null);
    setDeleteError(null);
    setDeletingRecipeId(recipe.recipeId);

    try {
      if (!recipeReader.delete) {
        throw new Error("Recipe deletion is not available.");
      }

      await recipeReader.delete(recipe.recipeId);

      setRecipes((currentRecipes) =>
        currentRecipes.filter((item) => item.recipeId !== recipe.recipeId),
      );
      setPlannerDays((currentDays) =>
        currentDays.map((day) => ({
          ...day,
          meals: day.meals.map((meal) => ({
            ...meal,
            recipeIds: meal.recipeIds.filter((id) => id !== recipe.recipeId),
          })),
        })),
      );

      setSelectedRecipeId((currentId) =>
        currentId === recipe.recipeId ? null : currentId,
      );
    } catch (error) {
      console.error("Unable to delete recipe:", error);
      setDeleteError("Unable to delete this recipe. Please try again.");
    } finally {
      setDeletingRecipeId(null);
    }
  }

  useEffect(() => {
    void reloadRecipes();
  }, [reloadRecipes]);

  useEffect(() => {
    let active = true;
    if (!tempRecipeRepository) return;
    void tempRecipeRepository
      .list()
      .then((nextTempRecipes) => {
        if (active) setTempRecipes(nextTempRecipes);
      })
      .catch(() => {
        if (active) setTempRecipes([]);
      });
    return () => {
      active = false;
    };
  }, [tempRecipeRepository]);

  const reloadTempRecipes = useCallback(async () => {
    if (!tempRecipeRepository) return;
    setTempRecipes(await tempRecipeRepository.list());
  }, [tempRecipeRepository]);

  useEffect(() => {
    if (!pendingShare?.url || !tempRecipeRepository?.capture) return;
    let active = true;
    setImportPending(true);
    setImportError(null);
    setImportSuccess(null);
    const request =
      shareRequest.current ??
      captureLink(tempRecipeRepository, pendingShare.url, pendingShare.text);
    shareRequest.current = request;
    request
      .then(async (result) => {
        if (!active) return;
        await reloadTempRecipes();
        setImportSuccess(
          result.duplicate
            ? "This link is already in your inbox."
            : "Link added to your inbox.",
        );
        onShareHandled?.();
      })
      .catch((error: unknown) => {
        if (active) setImportError(captureErrorMessage(error));
      })
      .finally(() => {
        if (shareRequest.current === request) shareRequest.current = null;
        if (active) setImportPending(false);
      });
    return () => {
      active = false;
    };
  }, [pendingShare, reloadTempRecipes, tempRecipeRepository, onShareHandled]);

  async function captureManualUrl(url: string, sharedText: string) {
    if (tempRecipeRepository?.capture) {
      setImportPending(true);
      setImportError(null);
      setImportSuccess(null);
      try {
        const result = await captureLink(tempRecipeRepository, url, sharedText);
        await reloadTempRecipes();
        if (pendingShare) onShareHandled?.();
        setImportSuccess(
          result.duplicate
            ? "This link is already in your inbox."
            : "Link added to your inbox.",
        );
      } catch (error) {
        setImportError(captureErrorMessage(error));
      } finally {
        setImportPending(false);
      }
      return;
    }
    await onImportUrl?.(url);
  }
  const [displayName, setDisplayName] = useState("");

  useEffect(() => {
    let active = true;
    if (!profileService) return;
    profileService
      .getCurrent()
      .then((profile) => {
        if (active) setDisplayName(profile.firstName);
      })
      .catch(() => {
        // The username remains available if the optional profile lookup fails.
      });
    return () => {
      active = false;
    };
  }, [profileService, user.id]);

  async function saveDisplayName(nextDisplayName: string) {
    if (!profileService) return;
    const profile = await profileService.updateDisplayName(nextDisplayName);
    setDisplayName(profile.firstName);
  }

  return (
    <main className={darkMode ? "page-shell dark-theme" : "page-shell"}>
      <section className="app-shell" aria-label={`Cookmarked ${page}`}>
        <header className="app-header">
          <div className="header-brand">
            <img src="/logo.jpg" className="logo" alt="" />
            <h1>Cookmarked</h1>
          </div>
          <div className="header-actions">
            <p className="location-label">{pageLabels[page]}</p>
            <span>{displayName || user.username}</span>
            <button
              className="filter-chip"
              onClick={onLogout}
              disabled={pending}
            >
              {pending ? "Logging out…" : "Log out"}
            </button>
          </div>
        </header>
        <div className="content-area">
          {page === "home" && selectedRecipe === null && (
            <>
              <div className="search-row">
                <label className="search-bar">
                  <SearchIcon />
                  <span className="sr-only">Search recipes</span>
                  <input
                    type="search"
                    placeholder="Search recipes"
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                  />
                </label>
              </div>
              <div className="recipe-filter-groups" aria-label="Recipe filters">
                <div className="recipe-filter-group" aria-label="Meal type filters">
                  <span className="filter-group-label">Meal type</span>
                  <div className="filter-row">
                    <button
                      type="button"
                      className={
                        selectedMealType === null
                          ? "filter-chip active"
                          : "filter-chip"
                      }
                      onClick={() => setSelectedMealType(null)}
                      aria-pressed={selectedMealType === null}
                    >
                      All meal types
                    </button>
                    {mealTypeFilters.map((mealType) => (
                      <button
                        type="button"
                        key={mealType}
                        className={
                          selectedMealType === mealType
                            ? "filter-chip active"
                            : "filter-chip"
                        }
                        onClick={() => setSelectedMealType(mealType)}
                        aria-pressed={selectedMealType === mealType}
                      >
                        {mealType}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="recipe-filter-group" aria-label="Course filters">
                  <span className="filter-group-label">Course</span>
                  <div className="filter-row">
                    <button
                      type="button"
                      className={
                        selectedCourse === null
                          ? "filter-chip active"
                          : "filter-chip"
                      }
                      onClick={() => setSelectedCourse(null)}
                      aria-pressed={selectedCourse === null}
                    >
                      All courses
                    </button>
                    {courseFilters.map((course) => (
                      <button
                        type="button"
                        key={course}
                        className={
                          selectedCourse === course
                            ? "filter-chip active"
                            : "filter-chip"
                        }
                        onClick={() => setSelectedCourse(course)}
                        aria-pressed={selectedCourse === course}
                      >
                        {course}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div className="recipe-list" aria-label="Recipe list">
                {deleteError && (
                  <p role="alert" className="recipe-delete-error">
                    {deleteError}
                  </p>
                )}
                {recipesLoading && <p role="status">Loading your recipes...</p>}
                {recipesError && <p role="alert">{recipesError}</p>}
                {!recipesLoading &&
                  !recipesError &&
                  filteredRecipes.length === 0 && (
                    <p>
                      {recipes.length === 0
                        ? "No recipes saved yet."
                        : normalizedSearchQuery &&
                            (selectedMealType !== null || selectedCourse !== null)
                          ? "No recipes match your search and selected filters."
                          : normalizedSearchQuery
                            ? "No recipes match your search."
                            : selectedMealType !== null || selectedCourse !== null
                              ? "No recipes match the selected filters."
                              : "No recipes found."}
                    </p>
                  )}
                {filteredRecipes.map((recipe, index) => (
                  <article className="recipe-card" key={recipe.recipeId}>
                    <button
                      type="button"
                      className="recipe-card-open"
                      onClick={() => setSelectedRecipeId(recipe.recipeId)}
                      aria-label={`More options for ${recipe.title}`}
                    >
                      <div
                        className="recipe-image-placeholder"
                        aria-hidden="true"
                      >
                        <RecipeThumbnail
                          thumbnailUrl={recipe.thumbnailUrl}
                          sourceUrl={recipe.url}
                          recipeMetadataService={recipeMetadataService}
                          fallback={index === 0 ? "/logo.jpg" : undefined}
                          alt=""
                        />
                      </div>
                      <div className="recipe-card-content">
                        <p className="recipe-kicker">
                          {index === 0 ? "Featured recipe" : "Saved recipe"}
                        </p>
                        <h2 title={recipe.title}>{recipe.title}</h2>
                        <p className="recipe-meta">
                          Prep time · {recipe.prepTime ?? "Not set"}
                        </p>
                      </div>
                    </button>
                    <div className="recipe-menu-container">
                      <button
                        type="button"
                        className="more-button"
                        aria-label={`More options for ${recipe.title}`}
                        aria-expanded={openRecipeMenuId === recipe.recipeId}
                        onClick={() =>
                          setOpenRecipeMenuId(
                            openRecipeMenuId === recipe.recipeId
                              ? null
                              : recipe.recipeId,
                          )
                        }
                      >
                        ···
                      </button>

                      {openRecipeMenuId === recipe.recipeId && (
                        <div className="recipe-dropdown">
                          <button
                            type="button"
                            className="recipe-delete-button"
                            disabled={deletingRecipeId === recipe.recipeId}
                            onClick={(event) => {
                              event.stopPropagation();
                              void handleDeleteRecipe(recipe);
                            }}
                          >
                            {deletingRecipeId === recipe.recipeId
                              ? "Deleting..."
                              : "Delete recipe"}
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            </>
          )}
          {page === "home" &&
            selectedRecipe &&
            (editSession?.recipeId === selectedRecipe.recipeId &&
            updateRecipe ? (
              <ImportPage
                recipeService={recipeService}
                recipeMetadataService={recipeMetadataService}
                recipe={selectedRecipe}
                saveRecipe={(draft) =>
                  updateRecipe(selectedRecipe.recipeId, draft)
                }
                onSaved={async () => {
                  await reloadRecipes();
                  setEditSession((current) =>
                    current === editSession ? null : current,
                  );
                }}
                onCancel={() => setEditSession(null)}
              />
            ) : (
              <RecipeDetailsPage
                recipe={selectedRecipe}
                recipeMetadataService={recipeMetadataService}
                onBack={() => setSelectedRecipeId(null)}
                onEdit={
                  updateRecipe
                    ? () =>
                        setEditSession({ recipeId: selectedRecipe.recipeId })
                    : undefined
                }
              />
            ))}
          {page === "planner" && (
            <PlannerPage
              days={plannerDays}
              setDays={setPlannerDays}
              recipes={recipes}
              recipesLoading={recipesLoading}
              recipesError={recipesError}
              onCreateRecipe={() => setPage("add")}
            />
          )}
          {page === "add" && (
            <>
              {tempRecipeRepository && (
                <section
                  className="page-panel import-inbox"
                  aria-labelledby="import-inbox-heading"
                >
                  <p className="eyebrow">Import inbox</p>
                  <h2 id="import-inbox-heading">Imported recipes:</h2>
                  {importPending && <p role="status">Importing shared link…</p>}
                  {importError && <p role="alert">{importError}</p>}
                  {importSuccess && <p role="status">{importSuccess}</p>}
                  {pendingShare && !pendingShare.url && (
                    <p role="status">
                      Shared text retained. Add the original post URL to import
                      it.
                    </p>
                  )}
                  {tempRecipes.length === 0 ? (
                    <p>No imported recipes waiting for review.</p>
                  ) : (
                    <div>
                      {tempRecipes.map((tempRecipe) => (
                        <button
                          type="button"
                          className={
                            selectedTempRecipeId === tempRecipe.recipeId
                              ? "filter-chip active"
                              : "filter-chip"
                          }
                          key={tempRecipe.recipeId}
                          onClick={() =>
                            setSelectedTempRecipeId(tempRecipe.recipeId)
                          }
                        >
                          {tempRecipe.title}
                        </button>
                      ))}
                    </div>
                  )}
                  <form
                    className="import-url-form"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const form = event.currentTarget;
                      const url = new FormData(form).get("recipeUrl");
                      const shareText = new FormData(form).get("shareText");
                      if (typeof url === "string") {
                        const trimmedUrl = url.trim();
                        void captureManualUrl(
                          trimmedUrl,
                          typeof shareText === "string" ? shareText : "",
                        );
                      }
                    }}
                  >
                    <label className="editor-field">
                      <span>Recipe URL</span>
                      <input
                        type="url"
                        name="recipeUrl"
                        defaultValue={pendingShare?.url ?? ""}
                        placeholder="https://example.com/recipe"
                        required
                      />
                    </label>
                    <label className="editor-field">
                      <span>Share text (optional)</span>
                      <textarea
                        name="shareText"
                        defaultValue={pendingShare?.text ?? ""}
                        rows={3}
                        placeholder="Add any text that came with the shared link"
                      />
                    </label>
                    <button
                      className="filter-chip active"
                      type="submit"
                      disabled={importPending}
                    >
                      {importPending ? "Importing..." : "Import URL"}
                    </button>
                  </form>
                </section>
              )}
              <ImportPage
                recipeService={recipeService}
                recipeMetadataService={recipeMetadataService}
                tempRecipe={selectedTempRecipe}
                saveDraft={
                  selectedTempRecipe && saveDraft
                    ? async (draft) => {
                        const { recipeId } = selectedTempRecipe;
                        await saveDraft(recipeId, draft);
                        const items = await tempRecipeRepository
                          ?.list()
                          .catch(() => undefined);
                        const refreshed = items?.find(
                          (item) => item.recipeId === recipeId,
                        );
                        setTempRecipes((current) =>
                          current.map((item) =>
                            item.recipeId === recipeId
                              ? {
                                  ...(refreshed ?? item),
                                  draft: refreshed?.draft ?? draft,
                                }
                              : item,
                          ),
                        );
                        return refreshed ? "saved" : "refresh_failed";
                      }
                    : undefined
                }
                saveRecipe={
                  selectedTempRecipeId !== null && tempRecipeRepository
                    ? (draft) =>
                        convertTempRecipe(
                          recipeService,
                          selectedTempRecipeId,
                          draft,
                        ).then((result) => {
                          setTempRecipes((current) =>
                            current.filter(
                              (tempRecipe) =>
                                tempRecipe.recipeId !== selectedTempRecipeId,
                            ),
                          );
                          setSelectedTempRecipeId((current) =>
                            current === selectedTempRecipeId ? null : current,
                          );
                          return result;
                        })
                    : undefined
                }
                onSaved={reloadRecipes}
              />
            </>
          )}
          {page === "settings" && (
            <SettingsPage
              username={user.username}
              displayName={displayName}
              darkMode={darkMode}
              onSaveDarkMode={onSaveDarkMode}
              onSaveDisplayName={saveDisplayName}
              onSavePassword={onSavePassword}
            />
          )}
        </div>
        <nav className="bottom-nav" aria-label="Main navigation">
          {navigation.map(([type, label]) => (
            <button
              className={page === type ? "nav-item active" : "nav-item"}
              aria-current={page === type ? "page" : undefined}
              onClick={() => {
                setSelectedRecipeId(null);
                setEditSession(null);
                setPage(type);
              }}
              key={label}
            >
              <NavigationIcon type={type} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
      </section>
    </main>
  );
}

const emptyRecipeReader: RecipeReader = { list: async () => [] };

export default function App({
  authService,
  profileService,
  recipeService,
  recipeMetadataService,
  recipeReader = emptyRecipeReader,
  tempRecipeRepository,
  onImportUrl,
  shareTargetService,
}: {
  authService: AuthService;
  profileService?: ProfileService;
  recipeService: RecipeService;
  recipeMetadataService: RecipeMetadataService | (() => RecipeMetadataService);
  recipeReader?: RecipeReader;
  tempRecipeRepository?: TempRecipeRepository;
  onImportUrl?: (url: string) => void | Promise<void>;
  shareTargetService?: ShareTargetService;
}) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [plannerDaysByUserId, setPlannerDaysByUserId] = useState(
    () => new Map<string, PlannerDay[]>(),
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [loggingOut, setLoggingOut] = useState(false);
  const [darkMode, setDarkMode] = useState(() => {
    if (typeof window === "undefined") {
      return false;
    }

    return window.localStorage.getItem("cookmarked-dark-mode") === "true";
  });

  useEffect(() => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem("cookmarked-dark-mode", String(darkMode));
    }
  }, [darkMode]);
  const [pendingShare, setPendingShare] = useState<SharedLink | null>(() => {
    return shareTargetService?.load() ?? null;
  });

  const clearPendingShare = useCallback(() => {
    setPendingShare(null);
    shareTargetService?.clear();
    const url = new URL(window.location.href);
    url.search = "";
    window.history.replaceState({}, "", `${url.pathname}${url.hash}`);
  }, [shareTargetService]);

  useEffect(() => {
    let active = true;
    let sessionChanged = false;
    setLoading(true);
    setError(null);
    const unsubscribe = authService.subscribe((next) => {
      if (!active) return;
      sessionChanged = true;
      setUser(next);
      setLoading(false);
      setError(null);
    });
    authService
      .restore()
      .then((next) => {
        if (active && !sessionChanged) {
          setUser(next);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active && !sessionChanged) {
          setUser(null);
          setLoading(false);
          setError("Unable to check your session. Please try again.");
        }
      });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [authService, attempt]);

  function updatePlannerDays(
    userId: string,
    action: SetStateAction<PlannerDay[]>,
  ) {
    setPlannerDaysByUserId((current) => {
      const days = current.get(userId) ?? [];
      const nextDays = typeof action === "function" ? action(days) : action;
      return nextDays === days
        ? current
        : new Map(current).set(userId, nextDays);
    });
  }

  async function logout() {
    if (loggingOut) return;
    setLoggingOut(true);
    setError(null);
    try {
      await authService.logout();
      setUser(null);
    } catch {
      setError("Unable to log out. Please try again.");
    } finally {
      setLoggingOut(false);
    }
  }

  if (!loading && user)
    return (
      <>
        {error && (
          <p role="alert" className="auth-notice">
            {error}
          </p>
        )}
        <SignedInApp
          profileService={profileService}
          recipeMetadataService={recipeMetadataService}
          onSavePassword={authService.updatePassword}
          recipeService={recipeService}
          key={user.id}
          user={user}
          onLogout={logout}
          pending={loggingOut}
          darkMode={darkMode}
          onSaveDarkMode={setDarkMode}
          recipeReader={recipeReader}
          plannerDays={plannerDaysByUserId.get(user.id) ?? []}
          setPlannerDays={(action) => updatePlannerDays(user.id, action)}
          tempRecipeRepository={tempRecipeRepository}
          onImportUrl={onImportUrl}
          pendingShare={pendingShare}
          onShareHandled={clearPendingShare}
        />
      </>
    );

  return (
    <main className={darkMode ? "page-shell dark-theme" : "page-shell"}>
      <section className="app-shell" aria-label="Cookmarked login">
        <header className="app-header">
          <div className="header-brand">
            <img src="/logo.jpg" className="logo" alt="" />
            <h1>Cookmarked</h1>
          </div>
        </header>
        <div className="content-area">
          {loading ? (
            <p role="status">Checking your session…</p>
          ) : error ? (
            <section className="page-panel">
              <p role="alert">{error}</p>
              <button
                className="filter-chip"
                onClick={() => setAttempt((value) => value + 1)}
              >
                Retry
              </button>
            </section>
          ) : (
            <LoginPage authService={authService} onSignedIn={setUser} />
          )}
        </div>
      </section>
    </main>
  );
}
