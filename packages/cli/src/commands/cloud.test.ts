import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cloudCommand } from "./cloud.js";

let cwd: string;
beforeEach(async () => {
  cwd = await mkdtemp(join(tmpdir(), "blyp-cloud-"));
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(cwd, { recursive: true, force: true });
});

it("writes only the project key and destination", async () => {
  vi.stubEnv("BLYP_CLOUD_API_KEY", "secret");
  vi.stubEnv("BLYP_PROJECT_KEY", "blyp_proj_example");
  await cloudCommand.run({ cwd, argv: ["init"] });
  expect(JSON.parse(await readFile(join(cwd, "blyp.config.json"), "utf8"))).toEqual({
    destination: "cloud", cloud: { projectKey: "blyp_proj_example" },
  });
});

it("preserves an existing executable config", async () => {
  const path = join(cwd, "blyp.config.mts");
  await writeFile(path, "custom");
  await expect(cloudCommand.run({ cwd, argv: ["init", "blyp_proj_test"] })).rejects.toThrow("already exists");
  expect(await readFile(path, "utf8")).toBe("custom");
});

it("rejects an API key passed as the project key", async () => {
  await expect(cloudCommand.run({ cwd, argv: ["init", "bly_secret"] })).rejects.toThrow("blyp_proj_");
});

it("requires a locally installed Cloud SDK for testing", async () => {
  await expect(cloudCommand.run({ cwd, argv: ["test"] })).rejects.toThrow("npm install");
});
