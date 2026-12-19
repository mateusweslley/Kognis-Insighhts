export type DeploymentVersion = {
  status: "ok";
  commit: string | null;
  commitShort: string | null;
  environment: string;
};

const COMMIT_PATTERN = /^[a-f0-9]{7,64}$/i;
const ENVIRONMENT_PATTERN = /^[a-z0-9_-]{1,32}$/i;

export function getDeploymentVersion(
  env: Record<string, string | undefined> = process.env,
): DeploymentVersion {
  const rawCommit = env.VERCEL_GIT_COMMIT_SHA?.trim() ?? "";
  const commit = COMMIT_PATTERN.test(rawCommit) ? rawCommit.toLowerCase() : null;
  const rawEnvironment = env.VERCEL_ENV?.trim() ?? "";
  const environment = ENVIRONMENT_PATTERN.test(rawEnvironment)
    ? rawEnvironment.toLowerCase()
    : env.NODE_ENV === "production"
      ? "production"
      : "development";

  return {
    status: "ok",
    commit,
    commitShort: commit ? commit.slice(0, 12) : null,
    environment,
  };
}
