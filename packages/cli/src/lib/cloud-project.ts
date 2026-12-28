import { existsSync, lstatSync, readFileSync } from "node:fs";
import { appendFile, writeFile } from "node:fs/promises";
import { execFileSync, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { CliError } from "./errors.js";
import { cloudOrigin, rpc } from "./cloud-client.js";

const configs = ["ts", "mts", "cts", "js", "mjs", "cjs", "json"].map(
  (ext) => "blyp.config." + ext,
);
function credentialFile(cwd: string) {
  const local = join(cwd, ".env.local");
  if (!existsSync(local))
    return existsSync(join(cwd, ".env.blyp")) ? ".env.blyp" : ".env.local";
  if (!lstatSync(local).isFile())
    throw new CliError("Expected a regular .env.local file.");
  return /^\s*(?:export\s+)?BLYP_CLOUD_API_KEY\s*=/m.test(
    readFileSync(local, "utf8"),
  )
    ? ".env.local"
    : ".env.blyp";
}
const integrations = {
  hono: "hono",
  express: "express",
  fastify: "fastify",
  elysia: "elysia",
  "@hyper/core": "hyperjs",
  next: "nextjs",
  "@nestjs/core": "nestjs",
  nuxt: "nuxt",
  "@sveltejs/kit": "sveltekit",
  astro: "astro",
  "react-router": "react-router",
  expo: "expo",
  convex: "convex",
};

function readJson(path: string) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    throw new CliError(
      "Could not parse " + path + ". Check the JSON and try again.",
    );
  }
}

export function inspect(cwd: string) {
  const manifest = join(cwd, "package.json");
  const pkg = existsSync(manifest) ? readJson(manifest) : null;
  const deps = { ...pkg?.devDependencies, ...pkg?.dependencies };
  const declared = pkg?.packageManager?.split("@")[0];
  const locks = [
    ["pnpm-lock.yaml", "pnpm"],
    ["bun.lock", "bun"],
    ["bun.lockb", "bun"],
    ["yarn.lock", "yarn"],
    ["package-lock.json", "npm"],
  ] as const;
  let dir = cwd;
  let detected: string | undefined;
  while (!detected) {
    detected = locks.find(([file]) => existsSync(join(dir, file)))?.[1];
    if (existsSync(join(dir, ".git")) || dirname(dir) === dir) break;
    dir = dirname(dir);
  }
  const manager = declared ?? detected ?? "npm";
  if (!["npm", "pnpm", "yarn", "bun"].includes(manager))
    throw new CliError("Unsupported package manager.");
  const frameworks = Object.entries(integrations)
    .filter(([dep]) => dep in deps)
    .map(([, name]) => name);
  // Hyper generates its project module and resolves it through tsconfig paths.
  if (
    !frameworks.includes("hyperjs") &&
    existsSync(join(cwd, "src/hyper/core/index.ts"))
  ) {
    frameworks.push("hyperjs");
  }
  const files = configs.filter((file) => existsSync(join(cwd, file)));
  const config = files[0];
  let linked: string | undefined;
  if (files.length === 1 && config === "blyp.config.json") {
    const data = readJson(join(cwd, config));
    if (
      data.destination === "cloud" &&
      typeof data.cloud?.projectKey === "string" &&
      /^blyp_proj_[\w-]+$/.test(data.cloud.projectKey)
    )
      linked = data.cloud.projectKey;
  }
  let sdk = false;
  // Node caches missing package manifests. Probing with require.resolve before install
  // would make the newly installed SDK invisible to cloud test in this process.
  for (const dir of createRequire(manifest).resolve.paths("@blyp/core") ?? []) {
    const path = join(dir, "@blyp/core/package.json");
    if (existsSync(path)) {
      sdk = Boolean(readJson(path).exports?.["./cloud"]);
      break;
    }
  }
  return {
    packageJson: !!pkg,
    sdkDependency: !!pkg?.dependencies?.["@blyp/core"],
    manager,
    frameworks,
    sdk,
    config,
    linked,
    runtime:
      frameworks.includes("hyperjs") || pkg?.engines?.bun || manager === "bun"
        ? "bun"
        : "node",
    guides: frameworks.map(
      (name) => "https://www.blyp.dev/docs/integrations/" + name,
    ),
  };
}

export function install(cwd: string, manager: string) {
  if (!["npm", "pnpm", "yarn", "bun"].includes(manager))
    throw new CliError("Unsupported package manager.");
  const args = [manager === "npm" ? "install" : "add", "@blyp/core@latest"];
  try {
    execFileSync(manager, args, { cwd, stdio: ["ignore", 2, 2] });
  } catch {
    throw new CliError(
      "SDK install failed. Run " + [manager, ...args].join(" "),
    );
  }
}

export async function link(cwd: string, projectKey: string, reuse = false) {
  if (!/^blyp_proj_[\w-]+$/.test(projectKey))
    throw new CliError(
      "Pass the blyp_proj_ key from Project Settings or set BLYP_PROJECT_KEY.",
    );
  const { config, linked } = inspect(cwd);
  if (reuse && linked === projectKey) return;
  const settings = { destination: "cloud", cloud: { projectKey } };
  if (config)
    throw new CliError(
      config +
        " already exists. Merge these settings manually:\n" +
        JSON.stringify(settings, null, 2),
    );
  await writeFile(
    join(cwd, "blyp.config.json"),
    JSON.stringify(settings, null, 2) + "\n",
    { flag: "wx" },
  );
}

function localKey(cwd: string) {
  const envName = credentialFile(cwd);
  const file = join(cwd, envName);
  if (!existsSync(file)) return undefined;
  if (!lstatSync(file).isFile())
    throw new CliError("Expected a regular .env.local file.");
  return readFileSync(file, "utf8").match(
    /^BLYP_CLOUD_API_KEY=(blyp_ing_[\w-]+)\s*$/m,
  )?.[1];
}

export function hasKey(cwd: string) {
  return Boolean(process.env.BLYP_CLOUD_API_KEY || localKey(cwd));
}

export function checkEnvironment(cwd: string) {
  const config = join(cwd, "blyp.config.json");
  if (existsSync(config)) {
    const cloud = readJson(config).cloud;
    if (
      cloud?.apiKey ||
      (cloud?.host && new URL(cloud.host).origin !== cloudOrigin())
    ) {
      throw new CliError(
        "Existing Cloud credentials or custom endpoint detected. Use blyp cloud test to check this configuration.",
      );
    }
  }
  if (!hasKey(cwd) && existsSync(join(cwd, credentialFile(cwd)))) {
    throw new CliError(
      "Preserving " +
        credentialFile(cwd) +
        ". Set BLYP_CLOUD_API_KEY in the environment and retry.",
    );
  }
}

export async function provision(
  cwd: string,
  organizationSlug: string,
  projectSlug: string,
) {
  if (hasKey(cwd))
    return process.env.BLYP_CLOUD_API_KEY
      ? "Using BLYP_CLOUD_API_KEY from the environment."
      : "Load " + credentialFile(cwd) + " on the server.";
  const envName = credentialFile(cwd);
  const file = join(cwd, envName);
  checkEnvironment(cwd);
  const ignore = join(cwd, ".gitignore");
  if (existsSync(ignore) && !lstatSync(ignore).isFile())
    throw new CliError("Expected a regular .gitignore file.");
  const rule = "/" + envName;
  if (
    !existsSync(ignore) ||
    !readFileSync(ignore, "utf8").split(/\r?\n/).includes(rule)
  ) {
    await appendFile(ignore, "\n" + rule + "\n");
  }
  const git = (args: string[]) =>
    spawnSync("git", args, { cwd, stdio: "ignore" }).status;
  if (
    git(["rev-parse", "--is-inside-work-tree"]) === 0 &&
    git(["check-ignore", "-q", "--", envName]) !== 0
  ) {
    throw new CliError(
      envName +
        " must be ignored and untracked. Set BLYP_CLOUD_API_KEY externally.",
    );
  }
  // Reserve the path before issuing a credential. Never overwrite a user's file.
  const { open } = await import("node:fs/promises");
  const handle = await open(file, "wx", 0o600);
  try {
    const { key } = await rpc<{ key: string }>("key", {
      organizationSlug,
      projectSlug,
    });
    if (!/^blyp_ing_[\w-]+$/.test(key))
      throw new CliError("Invalid ingestion key response.");
    await handle.writeFile("BLYP_CLOUD_API_KEY=" + key + "\n");
  } catch (error) {
    const { unlink } = await import("node:fs/promises");
    await unlink(file);
    throw error;
  } finally {
    await handle.close();
  }
  return (
    "Load " +
    envName +
    " on the server and set BLYP_CLOUD_API_KEY in deployment secrets."
  );
}

export async function testCloud(cwd: string, expected?: string) {
  const requireProject = createRequire(join(cwd, "package.json"));
  try {
    requireProject.resolve("@blyp/core/cloud");
  } catch {
    throw new CliError(
      "Install a Cloud-enabled SDK with npm install @blyp/core@latest.",
    );
  }
  const { loadConfig } = requireProject("@blyp/core");
  const config = loadConfig({ bootstrap: false });
  if (config.destination !== "cloud")
    throw new CliError(
      "Configure destination as cloud first with blyp cloud init.",
    );
  if (expected && config.cloud?.projectKey !== expected)
    throw new CliError(
      "Resolved SDK project does not match the selected project.",
    );
  const stored =
    !config.cloud?.apiKey && !process.env.BLYP_CLOUD_API_KEY && localKey(cwd);
  if (expected || stored) {
    const host = new URL(
      config.cloud?.host ||
        process.env.BLYP_CLOUD_URL ||
        "https://api.blyp.dev",
    );
    if (host.origin !== cloudOrigin())
      throw new CliError("Configured Cloud endpoint does not match the login.");
  }
  const { createCloudSender } = requireProject("@blyp/core/cloud");
  const sender = createCloudSender(
    stored ? { ...config, cloud: { ...config.cloud, apiKey: stored } } : config,
  );
  sender.send({
    level: "info",
    timestamp: new Date().toISOString(),
    message: "Hello from Blyp CLI",
  });
  await sender.flush();
  return { accepted: true };
}
