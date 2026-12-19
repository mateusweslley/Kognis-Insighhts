const STORAGE_KEY = "kognis:anonymous-device-id:v1";
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

type StorageLike = Pick<Storage, "getItem" | "setItem">;

export type AnonymousDeviceHashDependencies = {
  scope?: string;
  storage?: StorageLike | null;
  randomUUID?: () => string;
  digest?: (data: BufferSource) => Promise<ArrayBuffer>;
};

let ephemeralToken: string | null = null;

/**
 * Returns a SHA-256 hash of a random first-party device token.
 *
 * The token is not derived from hardware, IP address, user agent, or account
 * data. Only its hash is sent to the submission RPC, where it is used as one
 * rate-limit bucket. Failure is non-fatal: the database still applies the
 * per-survey limit when no device hash is available.
 */
export async function getOrCreateAnonymousDeviceHash(
  dependencies: AnonymousDeviceHashDependencies = {},
): Promise<string | null> {
  const token = getOrCreateAnonymousDeviceToken(dependencies);
  if (!token) {
    return null;
  }

  const digest =
    dependencies.digest ??
    (typeof crypto !== "undefined" && crypto.subtle
      ? crypto.subtle.digest.bind(crypto.subtle, "SHA-256")
      : null);

  if (!digest) {
    return null;
  }

  try {
    const hash = await digest(new TextEncoder().encode(dependencies.scope ? `${token}:${dependencies.scope}` : token));
    return Array.from(new Uint8Array(hash), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
  } catch {
    return null;
  }
}

function getOrCreateAnonymousDeviceToken(
  dependencies: AnonymousDeviceHashDependencies,
): string | null {
  const storage =
    dependencies.storage === undefined ? getBrowserStorage() : dependencies.storage;

  try {
    const storedToken = storage?.getItem(STORAGE_KEY);
    if (storedToken && TOKEN_PATTERN.test(storedToken)) {
      return storedToken;
    }
  } catch {
    // Storage can be unavailable in private browsing or embedded web views.
  }

  if (ephemeralToken) {
    return ephemeralToken;
  }

  const randomUUID =
    dependencies.randomUUID ??
    (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID.bind(crypto)
      : null);

  if (!randomUUID) {
    return null;
  }

  let token: string;
  try {
    token = randomUUID();
  } catch {
    return null;
  }

  if (!TOKEN_PATTERN.test(token)) {
    return null;
  }

  ephemeralToken = token;

  try {
    storage?.setItem(STORAGE_KEY, token);
  } catch {
    // Keep the in-memory token for this page session.
  }

  return token;
}

function getBrowserStorage(): StorageLike | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}
