import { describe, expect, it, vi } from "vitest";
import { SupabaseTempRecipeRepository } from "../../supabase/functions/_shared/data/SupabaseTempRecipeRepository";

describe("capture persistence", () => {
  const embed = {
    platform: "Instagram" as const,
    postUrl: "https://www.instagram.com/p/1/",
  };

  it("loads an embed reference after reloading the inbox", async () => {
    const row = {
      recipe_id: 1,
      url: "https://instagram.com/p/1?igsh=tracking",
      embed,
    };
    const select = vi.fn().mockReturnValue({
      eq: () => ({ order: async () => ({ data: [row] }) }),
    });
    const profile = {
      select: () => ({
        eq: () => ({ single: async () => ({ data: { user_id: 1 } }) }),
      }),
    };
    const repository = new SupabaseTempRecipeRepository({
      from: (table: string) => (table === "profile" ? profile : { select }),
    } as never);

    expect(await repository.list("owner")).toEqual([
      expect.objectContaining({ url: row.url, embed }),
    ]);
    expect(select.mock.calls[0][0]).toContain("embed");
  });

  it("carries the validated reference through the capture RPC", async () => {
    const row = {
      recipe_id: 1,
      title: "Soup",
      url: "https://instagram.com/p/1",
      shared_from_platform: "Instagram",
      embed,
    };
    const rpc = vi
      .fn()
      .mockResolvedValue({ data: { duplicate: false, capture: row } });
    const repository = new SupabaseTempRecipeRepository({ rpc } as never);

    const result = await repository.save({
      authUserId: "owner",
      canonicalUrl: row.url,
      platform: "Instagram",
      title: "Soup",
      embed,
    });

    expect(rpc).toHaveBeenCalledWith("capture_temp_recipe", {
      p_capture: expect.objectContaining({ embed }),
    });
    expect(result.capture.embed).toEqual(embed);
  });

  it("loads stored provenance with an inbox item", async () => {
    const order = vi.fn().mockResolvedValue({
      data: [
        {
          recipe_id: 1,
          title: "Soup",
          text: "Preview",
          post_text_source: "open_graph",
          post_text_completeness: "unknown",
          platform_api_status: "not_attempted",
        },
      ],
      error: null,
    });
    const select = vi
      .fn()
      .mockReturnValue({ eq: vi.fn().mockReturnValue({ order }) });
    const profile = {
      select: () => ({
        eq: () => ({
          single: async () => ({ data: { user_id: 1 }, error: null }),
        }),
      }),
    };
    const repo = new SupabaseTempRecipeRepository({
      from: (table: string) => (table === "profile" ? profile : { select }),
    } as never);

    const items = await repo.list("owner");

    expect(select.mock.calls[0][0]).toContain("post_text_source");
    expect(items[0]).toMatchObject({
      postTextSource: "open_graph",
      postTextCompleteness: "unknown",
      platformApiStatus: "not_attempted",
    });
  });

  it("sends and returns provenance through the capture RPC", async () => {
    const row = {
      recipe_id: 1,
      title: "Soup",
      text: "Preview",
      url: "https://instagram.com/p/1",
      shared_from_platform: "Instagram",
      post_text_source: "open_graph",
      post_text_completeness: "unknown",
      platform_api_status: "not_attempted",
    };
    const rpc = vi.fn().mockResolvedValue({
      data: { duplicate: false, capture: row },
      error: null,
    });
    const repo = new SupabaseTempRecipeRepository({ rpc } as never);
    const result = await repo.save({
      authUserId: "owner",
      canonicalUrl: row.url,
      platform: "Instagram",
      title: "Soup",
      description: "Preview",
      postTextSource: "open_graph",
      postTextCompleteness: "unknown",
      platformApiStatus: "not_attempted",
    });

    expect(rpc).toHaveBeenCalledWith("capture_temp_recipe", {
      p_capture: expect.objectContaining({
        post_text_source: "open_graph",
        post_text_completeness: "unknown",
        platform_api_status: "not_attempted",
      }),
    });
    expect(result.capture).toMatchObject({
      postTextSource: "open_graph",
      postTextCompleteness: "unknown",
      platformApiStatus: "not_attempted",
    });
  });
});
