import { describe, expect, it, vi } from "vitest";

import { getOrCreateAnonymousDeviceHash } from "@/lib/anonymous-device-hash";

function createStorage(initialValue: string | null = null) {
  let value = initialValue;
  return {
    getItem: vi.fn(() => value),
    setItem: vi.fn((_key: string, nextValue: string) => {
      value = nextValue;
    }),
  };
}

async function sha256(data: BufferSource): Promise<ArrayBuffer> {
  return crypto.subtle.digest("SHA-256", data);
}

describe("anonymous device hash", () => {
  it("creates, stores, and hashes a random token without returning it", async () => {
    const storage = createStorage();
    const randomUUID = vi.fn(() => "123e4567-e89b-42d3-a456-426614174000");

    const hash = await getOrCreateAnonymousDeviceHash({
      storage,
      randomUUID,
      digest: sha256,
    });

    expect(storage.setItem).toHaveBeenCalledWith(
      "kognis:anonymous-device-id:v1",
      "123e4567-e89b-42d3-a456-426614174000",
    );
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(hash).not.toContain("123e4567");
  });

  it("reuses a valid stored token", async () => {
    const storage = createStorage("123e4567-e89b-42d3-a456-426614174000");
    const randomUUID = vi.fn(() => "223e4567-e89b-42d3-a456-426614174000");

    const first = await getOrCreateAnonymousDeviceHash({
      storage,
      randomUUID,
      digest: sha256,
    });
    const second = await getOrCreateAnonymousDeviceHash({
      storage,
      randomUUID,
      digest: sha256,
    });

    expect(first).toBe(second);
    expect(randomUUID).not.toHaveBeenCalled();
  });

  it("returns null instead of blocking submission when hashing is unavailable", async () => {
    const storage = createStorage("123e4567-e89b-42d3-a456-426614174000");

    await expect(
      getOrCreateAnonymousDeviceHash({
        storage,
        digest: async () => {
          throw new Error("unavailable");
        },
      }),
    ).resolves.toBeNull();
  });
});
