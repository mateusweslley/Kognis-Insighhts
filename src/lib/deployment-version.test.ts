import { describe, expect, it } from "vitest";

import { getDeploymentVersion } from "@/lib/deployment-version";

describe("deployment version", () => {
  it("exposes only the validated commit and environment", () => {
    expect(
      getDeploymentVersion({
        VERCEL_GIT_COMMIT_SHA: "A2E52F5EAFAAA443FD1D45C1DA289CD85CDAE537",
        VERCEL_ENV: "preview",
        SECRET_EXAMPLE: "must-not-be-returned",
      }),
    ).toEqual({
      status: "ok",
      commit: "a2e52f5eafaaa443fd1d45c1da289cd85cdae537",
      commitShort: "a2e52f5eafaa",
      environment: "preview",
    });
  });

  it("falls back safely outside Vercel", () => {
    expect(getDeploymentVersion({ NODE_ENV: "development" })).toEqual({
      status: "ok",
      commit: null,
      commitShort: null,
      environment: "development",
    });
  });

  it("rejects malformed environment values", () => {
    expect(
      getDeploymentVersion({
        VERCEL_GIT_COMMIT_SHA: "not-a-commit;drop",
        VERCEL_ENV: "production\nsecret",
        NODE_ENV: "production",
      }),
    ).toEqual({
      status: "ok",
      commit: null,
      commitShort: null,
      environment: "production",
    });
  });
});
