import { describe, expect, it, vi } from "vitest";
import { AuthError } from "../../supabase/functions/_shared/domain/AuthGateway";
import { handlePasswordUpdate } from "../fakes/endpoints";

const origin = "https://cookmarked.edw20009.workers.dev";
const request = (body: string) =>
  new Request("https://api.example/password_update", {
    method: "POST",
    headers: {
      Origin: origin,
      Authorization: "Bearer user-token",
      "Content-Type": "application/json",
    },
    body,
  });

function gateway() {
  return { updatePassword: vi.fn().mockResolvedValue(undefined) };
}

describe("password update HTTP boundary", () => {
  it("updates an authenticated user's password", async () => {
    const passwordGateway = gateway();

    const response = await handlePasswordUpdate(
      request(JSON.stringify({ password: "NewPassword123!" })),
      passwordGateway,
      async () => "user-id",
      [origin],
    );

    expect(response.status).toBe(204);
    expect(passwordGateway.updatePassword).toHaveBeenCalledWith(
      "NewPassword123!",
    );
  });

  it("returns a stable weak-password error", async () => {
    const passwordGateway = gateway();

    const response = await handlePasswordUpdate(
      request(JSON.stringify({ password: "weak" })),
      passwordGateway,
      async () => "user-id",
      [origin],
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ code: "weak_password" });
    expect(passwordGateway.updatePassword).not.toHaveBeenCalled();
  });

  it("rejects an expired session before changing the password", async () => {
    const passwordGateway = gateway();

    const response = await handlePasswordUpdate(
      request(JSON.stringify({ password: "NewPassword123!" })),
      passwordGateway,
      async () => null,
      [origin],
    );

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ code: "unauthorized" });
    expect(passwordGateway.updatePassword).not.toHaveBeenCalled();
  });

  it("hides provider failure details", async () => {
    const passwordGateway = gateway();
    passwordGateway.updatePassword.mockRejectedValue(
      new AuthError("unavailable"),
    );

    const response = await handlePasswordUpdate(
      request(JSON.stringify({ password: "NewPassword123!" })),
      passwordGateway,
      async () => "user-id",
      [origin],
    );

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ code: "unavailable" });
  });
});
