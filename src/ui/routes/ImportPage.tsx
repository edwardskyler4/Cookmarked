import { useEffect, useRef, useState } from "react";
import type { RecipeService } from "../../services/recipeService";
import { RecipeSaveError } from "../../domain/repositories/RecipeApiRepository";
import type { TempRecipe } from "../../domain/models/TempRecipe";
import type { RecipeMetadataService } from "../../services/recipeMetadataService";
import type { Recipe } from "../../domain/models/Recipe";
import type { UnfinishedRecipeDraft } from "../../domain/repositories/RecipeApiRepository";
import SocialPostEmbed from "../components/SocialPostEmbed";
import RecipeThumbnail from "../components/RecipeThumbnail";

const urlMessage =
  "Source URL must include a valid domain (such as example.com) or be empty.";
const servingsMessage =
  "Serving Size must be an integer between -2147483648 and 2147483647.";

// Grid layout puts each label above its field with a small, consistent gap.
const fieldStyle = { display: "grid", gap: "0.5rem" } as const;

function normalizeSourceUrl(value: string): string | null {
  const scheme = value.match(/^https?:\/\//i);
  const singleSlashScheme = value.match(/^https?:\/(?!\/)/i);
  const url = scheme
    ? value
    : singleSlashScheme
      ? `https://${value.slice(singleSlashScheme[0].length)}`
      : `https://${value}`;
  try {
    const hostname = new URL(url).hostname;
    return /^https?:\/\/[^/\s]/i.test(url) && /\.[^.]+$/.test(hostname)
      ? url
      : null;
  } catch {
    return null;
  }
}

function isValidThumbnailUrl(value: string): boolean {
  if (!value.trim()) return true;

  try {
    const url = new URL(value.trim());

    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      /^[^.]+\..+/.test(url.hostname) &&
      !url.hostname.endsWith(".")
    );
  } catch {
    return false;
  }
}

type ImportPageProps = {
  recipeService: RecipeService;
  recipeMetadataService: RecipeMetadataService;
  tempRecipe?: TempRecipe;
  recipe?: Recipe;
  saveRecipe?: RecipeService["create"];
  saveDraft?: (
    draft: UnfinishedRecipeDraft,
  ) => Promise<"saved" | "refresh_failed">;
  onSaved?: () => void | Promise<void>;
  onCancel?: () => void;
};

type EditorSaveState = {
  pending?: boolean;
  saved?: string;
  error?: string;
  fieldErrors?: Record<string, string>;
  draftVersion: number;
};

export default function ImportPage(props: ImportPageProps) {
  const { recipe, tempRecipe, saveRecipe } = props;
  const editor = recipe
    ? `recipe-${recipe.recipeId}`
    : `inbox-${tempRecipe?.recipeId ?? "new"}`;
  const [saveStates, setSaveStates] = useState<Record<string, EditorSaveState>>(
    {},
  );
  const submitting = useRef(new Set<string>());
  const saveState = saveStates[editor] ?? { draftVersion: 0 };
  const { draftVersion } = saveState;
  return (
    <RecipeEditor
      key={`${editor}-${draftVersion}`}
      {...props}
      saveState={saveState}
      setSaveState={(state) =>
        setSaveStates((current) => ({ ...current, [editor]: state }))
      }
      showSaveSuccess={(unfinished, message) =>
        setSaveStates((current) => ({
          ...current,
          [editor]: {
            draftVersion: unfinished ? draftVersion + 1 : draftVersion,
            saved: message,
          },
          ...(!unfinished &&
          tempRecipe &&
          saveRecipe &&
          !current["inbox-new"]?.pending
            ? {
                "inbox-new": {
                  draftVersion: 0,
                  saved: "Recipe saved",
                },
              }
            : {}),
        }))
      }
      beginSave={() => {
        if (submitting.current.has(editor)) return false;
        submitting.current.add(editor);
        return true;
      }}
      endSave={() => submitting.current.delete(editor)}
    />
  );
}

function RecipeEditor({
  recipeService,
  recipeMetadataService,
  tempRecipe,
  recipe,
  saveRecipe,
  saveDraft,
  onSaved,
  onCancel,
  saveState,
  setSaveState,
  showSaveSuccess,
  beginSave,
  endSave,
}: ImportPageProps & {
  saveState: EditorSaveState;
  setSaveState: (state: EditorSaveState) => void;
  showSaveSuccess: (unfinished: boolean, message: string) => void;
  beginSave: () => boolean;
  endSave: () => void;
}) {
  const [clientErrors, setErrors] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState(false);

  const [metadata, setMetadata] = useState<{
    platform: string;
    sourceUrl: string;
  } | null>(null);
  const [metadataLoading, setMetadataLoading] = useState(false);
  const [metadataError, setMetadataError] = useState<string | null>(null);

  const {
    pending,
    saved,
    error: saveError,
    fieldErrors,
    draftVersion,
  } = saveState;
  const errors = { ...clientErrors, ...fieldErrors };
  const savedMessage = useRef<HTMLDivElement>(null);
  const metadataRequestId = useRef(0);
  const [editedSource, setEditedSource] = useState<string | null>(null);
  const [editedThumbnail, setEditedThumbnail] = useState<string | null>(null);
  const initial = tempRecipe?.draft ?? recipe;
  const sourceUrl = initial?.url ?? tempRecipe?.url ?? "";
  const initialThumbnail =
    initial?.thumbnailUrl ?? tempRecipe?.thumbnailUrl ?? "";
  const thumbnail = (editedThumbnail ?? initialThumbnail).trim();
  const sourceChanged =
    editedSource !== null &&
    normalizeSourceUrl(editedSource.trim()) !== normalizeSourceUrl(sourceUrl);

  useEffect(() => {
    // Focusing also brings the confirmation into view after saving at the bottom.
    if (saved) savedMessage.current?.focus();
  }, [saved]);

  // Immediate input feedback; the Edge Function independently enforces the rules.
  function validate(form: HTMLFormElement, unfinished: boolean) {
    const nextErrors: Record<string, string> = {};
    const fields = Array.from(form.elements).filter(
      (element): element is HTMLInputElement | HTMLTextAreaElement =>
        element instanceof HTMLInputElement ||
        element instanceof HTMLTextAreaElement,
    );
    for (const field of fields) {
      if (!unfinished && field.required && !field.value.trim()) {
        const label = document
          .getElementById(`${field.name}-label`)
          ?.textContent?.replace(" (Required)", "");
        nextErrors[field.name] = `${label} is required.`;
      } else if (field.name === "source" && field.value.trim()) {
        if (!normalizeSourceUrl(field.value.trim())) {
          nextErrors.source = urlMessage;
        }
      } else if (field.name === "servingSize" && field.value.trim()) {
        const value = field.value.trim();
        const servings = Number(value);
        if (
          !/^[+-]?\d+$/.test(value) ||
          !Number.isInteger(servings) ||
          servings < -2147483648 ||
          servings > 2147483647
        )
          nextErrors.servingSize = servingsMessage;
      } else if (field.name === "prepTime" && /[-−]\s*\d/.test(field.value)) {
        nextErrors.prepTime = "Prep time cannot be negative.";
      } else if (
        (field.name === "title" || field.name === "prepTime") &&
        [...field.value.trim()].length > 45
      ) {
        nextErrors[field.name] = "Use 45 characters or fewer.";
      } else if (
        field.name === "thumbnailUrl" &&
        field.value.trim() &&
        !isValidThumbnailUrl(field.value)
      ) {
        nextErrors.thumbnailUrl = "Enter a valid HTTP or HTTPS thumbnail URL.";
      }
    }
    setErrors(nextErrors);
    setChecked(true);
    fields.find((field) => nextErrors[field.name])?.focus();
    return Object.keys(nextErrors).length === 0;
  }

  async function checkMetadata(source: string) {
    const requestId = ++metadataRequestId.current;
    const normalizedUrl = normalizeSourceUrl(source.trim());

    if (!source.trim()) {
      setMetadata(null);
      setMetadataError(null);
      setMetadataLoading(false);
      return;
    }

    if (!normalizedUrl) {
      setMetadata(null);
      setMetadataError(urlMessage);
      setMetadataLoading(false);
      return;
    }

    setMetadata(null);
    setMetadataLoading(true);
    setMetadataError(null);

    try {
      const result = await recipeMetadataService.getMetadata(normalizedUrl);

      if (requestId !== metadataRequestId.current) return;

      setMetadata({
        platform: result.platform,
        sourceUrl: result.sourceUrl,
      });
    } catch {
      if (requestId !== metadataRequestId.current) return;

      setMetadata(null);
      setMetadataError(
        "Unable to check this link. You can still enter the recipe manually.",
      );
    } finally {
      if (requestId === metadataRequestId.current) {
        setMetadataLoading(false);
      }
    }
  }

  async function save(form: HTMLFormElement, unfinished: boolean) {
    if (!beginSave()) return;
    setSaveState({ draftVersion });
    if (!validate(form, unfinished)) {
      endSave();
      return;
    }
    const values = new FormData(form);
    const text = (name: string) => String(values.get(name) ?? "").trim();
    const sourceUrl = text("source");
    const normalizedSourceUrl = sourceUrl ? normalizeSourceUrl(sourceUrl)! : "";
    const matchingMetadata =
      metadata?.sourceUrl === normalizedSourceUrl ? metadata : null;
    setSaveState({ draftVersion, pending: true });
    try {
      const draft: UnfinishedRecipeDraft = {
        title: text("title"),
        prepTime: text("prepTime"),
        servings: text("servingSize") ? Number(text("servingSize")) : null,
        ingredients: text("ingredients"),
        instructions: text("directions"),
        mealType: text("mealType"),
        course: text("course"),
        url: sourceUrl ? normalizeSourceUrl(sourceUrl)! : "",
        note: text("notes"),
        nutritionInfo: text("nutrition"),
        description: text("description"),
        sharedFromPlatform:
          matchingMetadata?.platform ??
          (normalizeSourceUrl(initial?.url ?? tempRecipe?.url ?? "") ===
          normalizedSourceUrl
            ? (initial?.sharedFromPlatform ?? tempRecipe?.sharedFromPlatform)
            : "") ??
          "",
        thumbnailUrl: text("thumbnailUrl"),
      };
      let message = "Recipe saved";
      if (unfinished && saveDraft) {
        const result = await saveDraft(draft);
        message =
          result === "refresh_failed"
            ? "Draft saved. Unable to refresh the preview."
            : "Draft saved";
      } else {
        await (saveRecipe ?? recipeService.create)({
          ...draft,
          servings: Number(text("servingSize")),
        });
        if (recipe) {
          await onSaved?.();
        } else {
          form.reset();
          void onSaved?.();
        }
      }
      metadataRequestId.current++;
      setMetadataLoading(false);
      setMetadata(null);
      setMetadataError(null);
      setEditedSource(null);
      showSaveSuccess(unfinished, message);
    } catch (failure) {
      if (
        failure instanceof RecipeSaveError &&
        failure.code === "invalid_input" &&
        failure.field
      ) {
        const fieldNames: Record<string, string> = {
          url: "source",
          servings: "servingSize",
          instructions: "directions",
          note: "notes",
          nutritionInfo: "nutrition",
        };
        const field = fieldNames[failure.field] ?? failure.field;
        setSaveState({
          draftVersion,
          fieldErrors: {
            [field]:
              field === "source"
                ? urlMessage
                : field === "servingSize"
                  ? servingsMessage
                  : "Check this field and try again.",
          },
        });
      } else {
        setSaveState({
          draftVersion,
          error:
            failure instanceof RecipeSaveError &&
            failure.code === "unauthorized"
              ? "Your session has expired. Please log in again."
              : failure instanceof RecipeSaveError &&
                  failure.code === "profile_not_found"
                ? "Your account profile is missing. Contact your Cookmarked administrator."
                : failure instanceof RecipeSaveError &&
                    failure.code === "temp_recipe_not_found"
                  ? "This imported recipe is no longer available. Refresh your inbox."
                  : failure instanceof RecipeSaveError &&
                      failure.code === "recipe_not_found"
                    ? "This recipe is no longer available."
                    : unfinished
                      ? "Unable to save draft. Please try again."
                      : "Unable to save recipe. Please try again.",
        });
      }
    } finally {
      endSave();
    }
  }

  function validationAttributes(name: string) {
    return {
      disabled: pending,
      "aria-labelledby": `${name}-label`,
      "aria-invalid": errors[name] ? true : undefined,
      "aria-describedby": errors[name] ? `${name}-error` : undefined,
    } as const;
  }

  function fieldError(name: string) {
    return errors[name] ? (
      <span id={`${name}-error`} className="editor-field-error">
        {errors[name]}
      </span>
    ) : null;
  }

  return (
    <section className="page-panel recipe-editor" aria-labelledby="add-heading">
      <p className="eyebrow">Editor Form</p>
      {/* Keep the page name available to screen readers while showing the form title. */}
      <h2 id="add-heading" className="sr-only">
        Add
      </h2>
      {onCancel && (
        <button type="button" className="filter-chip" onClick={onCancel}>
          Back to recipe
        </button>
      )}
      <h3 id="recipe-heading">{recipe ? "Edit Recipe" : "New Recipe"}</h3>
      <SocialPostEmbed
        sourceUrl={sourceUrl}
        recipeMetadataService={
          sourceChanged ? undefined : recipeMetadataService
        }
        embed={
          sourceChanged ? undefined : (initial?.embed ?? tempRecipe?.embed)
        }
      />
      {tempRecipe && (
        <aside
          className="imported-recipe-reference"
          aria-labelledby="imported-recipe-heading"
        >
          <p className="eyebrow">Imported reference</p>
          <h4 id="imported-recipe-heading">{tempRecipe.title}</h4>
          <p>
            Full post details could not be verified. Open the original post for
            more information.
          </p>
          {tempRecipe.authorName && <p>Author: {tempRecipe.authorName}</p>}
          {tempRecipe.sharedFromPlatform && (
            <p>Shared from {tempRecipe.sharedFromPlatform}</p>
          )}
          {tempRecipe.url && tempRecipe.url !== sourceUrl && (
            <p>
              <a href={tempRecipe.url} target="_blank" rel="noreferrer">
                Open captured post
              </a>
            </p>
          )}
          {tempRecipe.text && (
            <div>
              <p>
                {tempRecipe.postTextSource === "open_graph"
                  ? "Post preview — copy only the details you want to keep:"
                  : tempRecipe.postTextSource === "platform_api"
                    ? "Platform-supplied text — it may be incomplete:"
                    : "Imported text — source unknown:"}
              </p>
              <pre>{tempRecipe.text}</pre>
            </div>
          )}
          {tempRecipe.sharedText && (
            <div>
              <p>Text shared with the link:</p>
              <pre>{tempRecipe.sharedText}</pre>
            </div>
          )}
        </aside>
      )}
      <form
        className="recipe-editor-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const submitter = (event.nativeEvent as SubmitEvent).submitter;
          void save(
            event.currentTarget,
            submitter?.getAttribute("value") === "draft",
          );
        }}
        onReset={() => {
          metadataRequestId.current++;
          setMetadataLoading(false);
          setErrors({});
          setChecked(false);
          setSaveState({ draftVersion });
          setEditedSource(null);
          setEditedThumbnail(null);
          setMetadata(null);
          setMetadataError(null);
        }}
      >
        {saveError && (
          <div className="editor-feedback editor-validation-error" role="alert">
            {saveError}
          </div>
        )}
        {(checked || fieldErrors) && Object.keys(errors).length > 0 && (
          <div className="editor-feedback editor-validation-error" role="alert">
            Cannot save recipe. Fix the highlighted fields below.
          </div>
        )}
        {saved && (
          <div
            className="editor-feedback editor-success"
            role="status"
            tabIndex={-1}
            ref={savedMessage}
          >
            {saved}
          </div>
        )}
        {/* Wrapping each control in its label associates that label with only that field. */}
        <label className="editor-field" style={fieldStyle}>
          <span id="source-label">Source URL</span>
          <input
            type="url"
            name="source"
            defaultValue={sourceUrl}
            onChange={(event) => {
              setEditedSource(event.currentTarget.value);
              metadataRequestId.current++;
              setMetadata(null);
              setMetadataLoading(false);
              setMetadataError(null);
            }}
            onBlur={(event) => {
              void checkMetadata(event.currentTarget.value);
            }}
            {...validationAttributes("source")}
          />
          {fieldError("source")}
        </label>
        {metadataLoading && <p role="status">Checking source link…</p>}

        {metadata?.platform && (
          <p role="status">
            Detected platform: <strong>{metadata.platform}</strong>
          </p>
        )}

        {metadataError && (
          <p className="editor-field-error" role="alert">
            {metadataError}
          </p>
        )}

        <label className="editor-field" style={fieldStyle}>
          <span id="title-label">
            Recipe Title <span className="field-hint">(Required)</span>
          </span>
          <input
            type="text"
            name="title"
            maxLength={45}
            defaultValue={initial?.title ?? tempRecipe?.title ?? ""}
            {...validationAttributes("title")}
            required
          />
          {fieldError("title")}
        </label>
        <label className="editor-field" style={fieldStyle}>
          <span>Description</span>
          <textarea
            name="description"
            disabled={pending}
            defaultValue={initial?.description ?? ""}
            rows={3}
            placeholder="Describe the recipe..."
          />
        </label>

        <label className="editor-field" style={fieldStyle}>
          <span id="thumbnailUrl-label">Thumbnail URL</span>
          <input
            type="url"
            name="thumbnailUrl"
            defaultValue={initialThumbnail}
            placeholder="https://example.com/image.jpg"
            onChange={(event) => {
              const value = event.currentTarget.value;
              setEditedThumbnail(value);

              setErrors((previous) => {
                const next = { ...previous };

                if (!value.trim() || isValidThumbnailUrl(value)) {
                  delete next.thumbnailUrl;
                } else {
                  next.thumbnailUrl =
                    "Enter a valid HTTP or HTTPS thumbnail URL.";
                }

                return next;
              });
            }}
            {...validationAttributes("thumbnailUrl")}
          />
          {fieldError("thumbnailUrl")}
        </label>
        {thumbnail && isValidThumbnailUrl(thumbnail) && (
          <RecipeThumbnail
            thumbnailUrl={thumbnail}
            sourceUrl={
              editedThumbnail === null && !sourceChanged ? sourceUrl : undefined
            }
            recipeMetadataService={recipeMetadataService}
            className="recipe-thumbnail-preview"
            alt="Recipe thumbnail"
          />
        )}
        <div className="editor-field-row">
          <label className="editor-field" style={fieldStyle}>
            <span>Meal Type</span>
            <select
              name="mealType"
              disabled={pending}
              defaultValue={
                initial?.mealType === "N/A" ? "" : (initial?.mealType ?? "")
              }
            >
              <option value="">Select meal type</option>
              <option>Breakfast</option>
              <option>Lunch</option>
              <option>Dinner</option>
              <option>Supper</option>
              <option>Snack</option>
            </select>
          </label>
          <label className="editor-field" style={fieldStyle}>
            <span>Course</span>
            <select
              name="course"
              disabled={pending}
              defaultValue={
                initial?.course === "N/A" ? "" : (initial?.course ?? "")
              }
            >
              <option value="">Select course</option>
              <option>Dessert</option>
              <option>Entree</option>
              <option>Side</option>
              <option>Beverage</option>
              <option>Appetizer</option>
            </select>
          </label>
        </div>
        <div className="editor-field-row">
          <label className="editor-field" style={fieldStyle}>
            <span id="prepTime-label">
              Prep Time <span className="field-hint">(Required)</span>
            </span>
            <input
              type="text"
              name="prepTime"
              defaultValue={initial?.prepTime ?? ""}
              maxLength={45}
              {...validationAttributes("prepTime")}
              required
              placeholder="e.g. 30 min"
            />
            {fieldError("prepTime")}
          </label>
          <label className="editor-field" style={fieldStyle}>
            <span id="servingSize-label">
              Serving Size <span className="field-hint">(Required)</span>
            </span>
            <input
              type="text"
              name="servingSize"
              defaultValue={initial?.servings ?? ""}
              {...validationAttributes("servingSize")}
              required
              inputMode="numeric"
              placeholder="e.g. 4"
            />
            {fieldError("servingSize")}
          </label>
        </div>
        <label className="editor-field" style={fieldStyle}>
          <span id="ingredients-label">
            Ingredients <span className="field-hint">(Required)</span>
          </span>
          <textarea
            name="ingredients"
            defaultValue={initial?.ingredients ?? ""}
            {...validationAttributes("ingredients")}
            required
            rows={5}
          />
          {fieldError("ingredients")}
        </label>
        <label className="editor-field" style={fieldStyle}>
          <span id="directions-label">
            Directions <span className="field-hint">(Required)</span>
          </span>
          <textarea
            name="directions"
            defaultValue={initial?.instructions ?? ""}
            {...validationAttributes("directions")}
            required
            rows={5}
          />
          {fieldError("directions")}
        </label>
        <label className="editor-field" style={fieldStyle}>
          <span>Nutritional Information</span>
          <textarea
            name="nutrition"
            disabled={pending}
            rows={4}
            defaultValue={initial?.nutritionInfo ?? ""}
          />
        </label>
        <label className="editor-field" style={fieldStyle}>
          <span>Notes</span>
          <textarea
            name="notes"
            rows={4}
            defaultValue={initial?.note ?? ""}
            disabled={pending}
          />
        </label>
        <div className="editor-actions">
          <button className="filter-chip" type="reset" disabled={pending}>
            Clear
          </button>
          <button
            className="filter-chip active"
            type="submit"
            disabled={pending}
          >
            {pending ? "Saving…" : "Save"}
          </button>
          {saveDraft && (
            <button
              className="filter-chip"
              type="submit"
              value="draft"
              disabled={pending}
            >
              Save draft
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
