import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { instrument } from "../lib/cloud-middleware.js";
import { inspect, provision } from "../lib/cloud-project.js";
import { runCloud } from "./cloud.js";
import { rpc } from "../lib/cloud-client.js";

vi.mock("../lib/cloud-client.js", () => ({
  rpc: vi.fn(),
  login: vi.fn(),
  dashboard: () => "https://cloud.blyp.dev",
}));
let cwd: string;
beforeEach(async () => {
  cwd = await mkdtemp(join(tmpdir(), "blyp-setup-"));
  vi.stubEnv("BLYP_CLOUD_API_KEY", "");
  await writeFile(
    join(cwd, "package.json"),
    JSON.stringify({
      packageManager: "pnpm@10",
      dependencies: { hono: "*" },
    }),
  );
});
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
  await rm(cwd, { recursive: true, force: true });
});

it("diagnoses a project offline without printing API keys", async () => {
  vi.stubEnv("BLYP_CLOUD_API_KEY", "never-print-this");
  const data = await runCloud("doctor", ["--non-interactive", "--json"], cwd);
  expect(data).toMatchObject({
    manager: "pnpm",
    frameworks: ["hono"],
    credentialPresent: true,
  });
  expect(JSON.stringify(data)).not.toContain("never-print-this");
  expect(rpc).not.toHaveBeenCalled();
});

it("does not choose between organizations or projects in automation", async () => {
  vi.mocked(rpc).mockResolvedValueOnce([{ slug: "one" }, { slug: "two" }]);
  await expect(
    runCloud("setup", ["--cloud", "--non-interactive"], cwd),
  ).rejects.toThrow("--org");
  vi.mocked(rpc)
    .mockResolvedValueOnce([{ slug: "one" }])
    .mockResolvedValueOnce([{ slug: "alpha" }, { slug: "beta" }]);
  await expect(
    runCloud("cloud", ["link", "--non-interactive"], cwd),
  ).rejects.toThrow("--project");
  expect(inspect(cwd).config).toBeUndefined();
});

it("keeps generated credentials private and reuses them", async () => {
  vi.mocked(rpc).mockResolvedValue({ key: "blyp_ing_fixture" });
  await provision(cwd, "example", "test");
  const path = join(cwd, ".env.local");
  expect((await stat(path)).mode & 0o777).toBe(0o600);
  expect(await readFile(join(cwd, ".gitignore"), "utf8")).toContain(
    "/.env.local",
  );
  expect(await provision(cwd, "example", "test")).toContain(".env.local");
  expect(rpc).toHaveBeenCalledTimes(1);
});

it("preserves existing environment files and rejects conflicting flags", async () => {
  const path = join(cwd, ".env.local");
  await writeFile(path, "USER_SETTING=x");
  vi.mocked(rpc).mockResolvedValue({ key: "blyp_ing_fixture" });
  expect(await provision(cwd, "example", "app")).toContain(".env.blyp");
  vi.clearAllMocks();
  expect(await readFile(path, "utf8")).toBe("USER_SETTING=x");
  await expect(
    runCloud(
      "setup",
      ["--cloud", "--create", "app", "--project", "existing"],
      cwd,
    ),
  ).rejects.toThrow();
  expect(rpc).not.toHaveBeenCalled();
});

it.each([
  [
    "hono",
    'import { Hono } from "hono";\nconst app = new Hono();',
    '.use("*",',
  ],
  [
    "express",
    'import express from "express";\nconst app = express();',
    ".use(",
  ],
  [
    "elysia",
    'import { Elysia } from "elysia";\nexport default new Elysia().get("/", "ok");',
    ".use(",
  ],
  [
    "hyperjs",
    'import { Hyper } from "@hyper/core";\nexport default new Hyper();',
    ".use(",
  ],
  [
    "fastify",
    'import Fastify from "fastify";\nconst app = Fastify();',
    ".register(",
  ],
])(
  "instruments a simple %s server just once",
  async (adapter, source, hook) => {
    const path = join(cwd, "index.ts");
    await writeFile(path, source);
    expect(await instrument(cwd, [adapter])).toContain("Registered");
    const result = await readFile(path, "utf8");
    expect(result).toContain(hook);
    expect(result).toContain("clientLogging: false");
    await instrument(cwd, [adapter]);
    expect(await readFile(path, "utf8")).toBe(result);
  },
);

it("leaves ambiguous applications untouched", async () => {
  const path = join(cwd, "app.ts");
  const source =
    'import { Hono } from "hono";\nconst a = new Hono(); const b = new Hono();';
  await writeFile(path, source);
  expect(await instrument(cwd, ["hono"])).toContain("Manual");
  expect(await readFile(path, "utf8")).toBe(source);
});

it("detects Hyper projects generated without an npm framework dependency", async () => {
  await writeFile(join(cwd, "package.json"), "{}");
  await mkdir(join(cwd, "src/hyper/core"), { recursive: true });
  await writeFile(
    join(cwd, "src/hyper/core/index.ts"),
    "export class Hyper {}",
  );
  expect(inspect(cwd)).toMatchObject({
    frameworks: ["hyperjs"],
    runtime: "bun",
  });
});

it("leaves a configured Cloud key alone and never echoes it", async () => {
  await writeFile(
    join(cwd, "blyp.config.json"),
    JSON.stringify({
      destination: "cloud",
      cloud: { projectKey: "blyp_proj_demo", apiKey: "private-value" },
    }),
  );
  await expect(runCloud("setup", ["--cloud"], cwd)).rejects.toThrow(
    "Existing Cloud credentials",
  );
  expect(rpc).not.toHaveBeenCalled();
  expect(JSON.stringify(inspect(cwd))).not.toContain("private-value");
});
