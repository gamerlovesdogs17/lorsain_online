/** Session signing, sign-in providers and account gates. */

function authSecret(): string | undefined {
  return process.env.AUTH_SECRET;
}

export const authConfig = {
  authSecret,
  authSecretForTests: () => authSecret() ?? "test-secret-placeholder",
  adminRegistrationKey: () => process.env.ADMIN_REGISTRATION_KEY,
  testSecret: () => process.env.TEST_SECRET,
  turnstileSecretKey: () => process.env.TURNSTILE_SECRET_KEY?.trim() || undefined,
  allowUnprotectedRegistration: () => process.env.AHD_ALLOW_UNPROTECTED_REGISTRATION === "1",

  accountFieldsMode: () => process.env.AHD_ACCOUNT_FIELDS_MODE,
  usernameMode: () => process.env.AHD_USERNAME_MODE,
  accountsUrl: () => process.env.LAKESIDE_ACCOUNTS_URL,
  accountsInternalToken: () => process.env.LAKESIDE_ACCOUNTS_INTERNAL_TOKEN,
} as const;
