import { describe, expect, it, vi } from "vitest";
import { AuthError } from "../../supabase/functions/_shared/domain/AuthGateway";
import { updatePassword } from "../../supabase/functions/_shared/services/updatePassword";

function gateway() {
  return { updatePassword: vi.fn().mockResolvedValue(undefined) };
}

describe("updatePassword", () => {
  it("updates the password through the gateway", async () => {
    const passwordGateway = gateway();

    await updatePassword(passwordGateway, { password: "NewPassword123!" });

    expect(passwordGateway.updatePassword).toHaveBeenCalledWith(
      "NewPassword123!",
    );
  });

  it.each([null, {}, { password: 123 }])(
    "rejects malformed password input %j",
    async (input) => {
      const passwordGateway = gateway();

      await expect(updatePassword(passwordGateway, input)).rejects.toMatchObject(
        { code: "invalid_input" },
      );
      expect(passwordGateway.updatePassword).not.toHaveBeenCalled();
    },
  );

  it("rejects a weak password before calling the gateway", async () => {
    const passwordGateway = gateway();

    await expect(
      updatePassword(passwordGateway, { password: "weak" }),
    ).rejects.toMatchObject({ code: "weak_password" });
    expect(passwordGateway.updatePassword).not.toHaveBeenCalled();
  });

  it("maps an unexpected provider failure to unavailable", async () => {
    const passwordGateway = gateway();
    passwordGateway.updatePassword.mockRejectedValue(new Error("provider detail"));

    await expect(
      updatePassword(passwordGateway, { password: "NewPassword123!" }),
    ).rejects.toMatchObject({ code: "unavailable" });
  });

  it("preserves a provider weak-password error", async () => {
    const passwordGateway = gateway();
    passwordGateway.updatePassword.mockRejectedValue(
      new AuthError("weak_password"),
    );

    await expect(
      updatePassword(passwordGateway, { password: "NewPassword123!" }),
    ).rejects.toMatchObject({ code: "weak_password" });
  });
});
