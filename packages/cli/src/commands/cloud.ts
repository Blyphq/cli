import { parseArgs } from "node:util";
import { isCancel, select } from "@clack/prompts";
import {
  dashboard,
  login,
  logout,
  rpc,
  type Project,
  type Organization,
} from "../lib/cloud-client.js";
import {
  checkEnvironment,
  hasKey,
  inspect,
  install,
  link,
  provision,
  testCloud,
} from "../lib/cloud-project.js";
import { instrument } from "../lib/cloud-middleware.js";
import { CliError } from "../lib/errors.js";
import type { CommandDefinition } from "../types.js";

const usage = [
  "blyp cloud login [--no-browser] | logout | whoami | organizations list",
  "blyp cloud projects list [--org slug] | projects create --org slug --name name [--region us|eu]",
  "blyp cloud link [--org slug --project slug] | status | logs | init [project-key] | test",
  "blyp setup --cloud [--org slug] [--project slug | --create name] [--region us|eu] [--no-instrument]",
  "blyp doctor",
  "Use --json for structured output and --non-interactive to disable prompts and browser login.",
].join("\n");

async function choose<T extends Organization>(
  items: T[],
  slug: string | undefined,
  kind: string,
  interactive: boolean,
): Promise<T> {
  const match = slug
    ? items.find((item) => item.slug === slug)
    : items.length === 1
      ? items[0]
      : undefined;
  if (match) return match;
  if (slug || !items.length || !interactive) {
    const hint =
      kind === "org"
        ? "Create an organization in the dashboard if needed."
        : "Use setup --cloud --create <name> to create a project.";
    throw new CliError(
      "Specify --" + kind + " with an accessible slug. " + hint,
    );
  }
  const choice = await select({
    message: "Select " + kind,
    options: items.map((i) => ({
      label: i.name + " (" + i.slug + ")",
      value: i.slug,
    })),
  });
  if (isCancel(choice)) throw new CliError("Cancelled.");
  return items.find((item) => item.slug === choice)!;
}

export async function runCloud(
  command: string,
  args: readonly string[],
  cwd: string,
): Promise<unknown> {
  const { values: opts, positionals } = parseArgs({
    args: [...args],
    allowPositionals: true,
    options: {
      org: { type: "string" },
      project: { type: "string" },
      create: { type: "string" },
      name: { type: "string" },
      region: { type: "string" },
      cloud: { type: "boolean" },
      json: { type: "boolean" },
      "non-interactive": { type: "boolean" },
      "no-browser": { type: "boolean" },
      "no-instrument": { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (opts.help || (command === "cloud" && !positionals.length))
    return { usage };
  const nonInteractive = !!opts["non-interactive"];
  const prompt = !nonInteractive && !!process.stdin.isTTY && !opts.json;
  const action = command === "cloud" ? positionals.join(" ") : command;
  if (command !== "cloud" && positionals.length) throw new CliError(usage);
  const init =
    command === "cloud" && positionals[0] === "init" && positionals.length <= 2;
  const allowed: Record<string, string[]> = {
    "organizations list": [],
    "projects list": ["org"],
    "projects create": ["org", "name", "region"],
    setup: [
      "org",
      "project",
      "create",
      "region",
      "cloud",
      "no-instrument",
      "no-browser",
    ],
    link: ["org", "project"],
    logs: ["org", "project"],
    status: [],
    doctor: [],
    whoami: [],
    login: ["no-browser"],
    logout: [],
    test: [],
    init: [],
  };
  if (command === "cloud" && ["setup", "doctor"].includes(action))
    throw new CliError(usage);
  const flags = allowed[init ? "init" : action];
  if (
    !Array.isArray(flags) ||
    Object.keys(opts).some(
      (k) => !["json", "non-interactive", ...flags].includes(k),
    )
  )
    throw new CliError(usage);
  if (init) {
    await link(
      cwd,
      (positionals[1] ?? process.env.BLYP_PROJECT_KEY ?? "").trim(),
    );
    return {
      config: "blyp.config.json",
      next: "Set BLYP_CLOUD_API_KEY on the server and run blyp cloud test.",
    };
  }
  if (action === "login") return login(nonInteractive, opts["no-browser"]);
  if (action === "logout") return logout();
  if (action === "whoami") return rpc("whoami");
  if (action === "test") return testCloud(cwd);
  if (action === "organizations list") return rpc("organizations");
  const local = inspect(cwd);
  if (action === "doctor")
    return { ...local, credentialPresent: hasKey(cwd), node: process.version };
  const setup = action === "setup";
  const creating = action === "projects create" || opts.create !== undefined;
  const name = (opts.create ?? opts.name)?.trim();
  const dataRegion = (opts.region ?? "US").toUpperCase();
  if (creating && (!name || opts.project || !["US", "EU"].includes(dataRegion)))
    throw new CliError(usage);
  if (!creating && opts.region)
    throw new CliError("Use --region only when creating a project.");
  if (setup) {
    if (!opts.cloud || !local.packageJson)
      throw new CliError(
        "Run blyp setup --cloud in the application directory containing package.json.",
      );
    if (local.config && (!local.linked || creating))
      throw new CliError(
        "Preserving " + local.config + ". Merge Cloud settings manually.",
      );
    checkEnvironment(cwd);
    await login(nonInteractive, opts["no-browser"]);
  }
  if (action === "status" && !local.linked)
    throw new CliError("No JSON project link. Run blyp cloud link.");
  const orgs = await rpc<Organization[]>("organizations");
  if (!orgs.length)
    throw new CliError(
      "Create an organization at " + dashboard() + "/onboarding and retry.",
    );
  const linked =
    local.linked &&
    !opts.project &&
    !opts.org &&
    !creating &&
    action !== "projects list";
  let org: Organization;
  let project: Project;
  if (linked) {
    const matches = [];
    for (const organization of orgs) {
      const projects = await rpc<Project[]>("projects", {
        organizationSlug: organization.slug,
      });
      const found = projects.find((p) => p.projectKey === local.linked);
      if (found) matches.push({ org: organization, project: found });
    }
    if (!matches[0])
      throw new CliError("The linked project is unavailable to this account.");
    ({ org, project } = matches[0]);
  } else {
    org = await choose(orgs, opts.org, "org", prompt);
    const organizationSlug = org.slug;
    if (creating) {
      project = await rpc<Project>("create", {
        organizationSlug,
        name,
        dataRegion,
      });
    } else {
      const projects = await rpc<Project[]>("projects", { organizationSlug });
      if (action === "projects list") return projects;
      if (setup && !projects.length && prompt && !opts.project) {
        const { text } = await import("@clack/prompts");
        const value = await text({
          message:
            "Create a Cloud project in " +
            org.name +
            " (US region). Enter a project name or cancel.",
        });
        if (isCancel(value) || !value.trim()) throw new CliError("Cancelled.");
        project = await rpc<Project>("create", {
          organizationSlug,
          name: value.trim(),
          dataRegion: "US",
        });
      } else {
        project = await choose(projects, opts.project, "project", prompt);
      }
    }
  }
  const target = { organizationSlug: org.slug, projectSlug: project.slug };
  const url =
    dashboard() +
    "/organization/" +
    encodeURIComponent(org.slug) +
    "/project/" +
    encodeURIComponent(project.slug);
  const result = { ...target, region: project.dataRegion, url };
  if (action === "logs") return rpc("logs", target);
  if (action === "status")
    return { ...result, sdk: local.sdk, credentialPresent: hasKey(cwd) };
  if (action === "projects create") return result;
  if (!setup && action !== "link") throw new CliError(usage);
  if (local.config && local.linked !== project.projectKey)
    throw new CliError("Refusing to replace " + local.config + ".");
  if (setup && (!local.sdk || !local.sdkDependency)) {
    install(cwd, local.manager);
    if (!inspect(cwd).sdk)
      throw new CliError(
        "The Cloud SDK is unavailable in this package. Check workspace dependencies.",
      );
  }
  await link(cwd, project.projectKey, true);
  if (!setup) return { ...result, config: "blyp.config.json" };
  const credential = await provision(cwd, org.slug, project.slug);
  await testCloud(cwd, project.projectKey);
  const integration = opts["no-instrument"]
    ? "Skipped"
    : await instrument(cwd, local.frameworks);
  return {
    ...result,
    credential,
    accepted: true,
    integration,
    frameworks: local.frameworks,
    guides: local.guides,
  };
}

function define(name: string, description: string): CommandDefinition {
  return {
    name,
    description,
    usage: usage
      .split("\n")
      .filter((line) => line.startsWith("blyp " + name))
      .join("\n    "),
    async run({ argv, cwd }) {
      const result = await runCloud(name, argv, cwd);
      if (argv.includes("--json")) console.log(JSON.stringify(result));
      else if (result && typeof result === "object" && "usage" in result)
        console.log(result.usage);
      else console.log(JSON.stringify(result, null, 2));
    },
  };
}
export const cloudCommand = define("cloud", "Connect and manage Blyp Cloud.");
export const setupCommand = define(
  "setup",
  "Set up logging and verify Cloud delivery.",
);
export const doctorCommand = define(
  "doctor",
  "Inspect the application and SDK without changing files.",
);
