import { AuthError } from "../domain/AuthGateway.ts";
import type { PasswordUpdateGateway } from "../domain/PasswordUpdateGateway.ts";

const hasLetter = /[a-zA-Z]/;
const hasNumber = /[0-9]/;
const hasSpecialCharacter = /[!@#$%^&*]/;

function isWeakPassword(password: string): boolean {
  return (
    password.length < 8 ||
    !hasLetter.test(password) ||
    !hasNumber.test(password) ||
    !hasSpecialCharacter.test(password)
  );
}

export async function updatePassword(
  gateway: PasswordUpdateGateway,
  input: unknown,
): Promise<void> {
  if (
    !input ||
    typeof input !== "object" ||
    !("password" in input) ||
    typeof input.password !== "string" ||
    !input.password
  ) {
    throw new AuthError("invalid_input");
  }

  if (isWeakPassword(input.password)) throw new AuthError("weak_password");

  try {
    await gateway.updatePassword(input.password);
  } catch (error) {
    if (error instanceof AuthError) throw error;
    throw new AuthError("unavailable");
  }
}
