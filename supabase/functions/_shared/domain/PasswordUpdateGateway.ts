export interface PasswordUpdateGateway {
  updatePassword(password: string): Promise<void>;
}
