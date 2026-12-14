import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { CliError } from "../lib/errors.js";
import { showNote } from "../lib/output.js";
import type { CommandDefinition } from "../types.js";

const usage = "blyp cloud init [project-key] | blyp cloud test";
const instructions = [
  "Create an API key at https://cloud.blyp.dev/account/api-keys.",
  "Set BLYP_CLOUD_API_KEY in your server environment and the shell running the CLI.",
  "Run blyp cloud test to send a test event with the installed SDK.",
].join("\n");

export const cloudCommand: CommandDefinition = {
  name: "cloud",
  description: "Configure Blyp Cloud or send a test event.",
  usage,
  async run({ argv, cwd }) {
    const [action, key, extra] = argv;
    if (!action || action === "--help" || action === "-h") {
      showNote(usage, instructions);
      return;
    }
    if (action === "init" && extra === undefined) {
      const projectKey = (key ?? process.env.BLYP_PROJECT_KEY)?.trim();
      if (!projectKey || !/^blyp_proj_[\w-]+$/.test(projectKey)) {
        throw new CliError("Pass the blyp_proj_ key from Project Settings or set BLYP_PROJECT_KEY.");
      }
      const existing = ["ts", "mts", "cts", "js", "mjs", "cjs", "json"]
        .map((extension) => "blyp.config." + extension)
        .find((file) => existsSync(join(cwd, file)));
      const config = { destination: "cloud", cloud: { projectKey } };
      if (existing) {
        throw new CliError(
          existing + " already exists. Merge these settings manually:\n" +
          JSON.stringify(config, null, 2) + "\n" + instructions,
        );
      }
      await writeFile(join(cwd, "blyp.config.json"), JSON.stringify(config, null, 2) + "\n", { flag: "wx" });
      showNote("Created blyp.config.json", instructions);
      return;
    }
    if (action !== "test" || key !== undefined) throw new CliError(usage);

    const requireProject = createRequire(join(cwd, "package.json"));
    try {
      requireProject.resolve("@blyp/core/cloud");
    } catch {
      throw new CliError("Install a Cloud-enabled SDK with npm install @blyp/core@latest.");
    }
    const { loadConfig } = requireProject("@blyp/core");
    const config = loadConfig({ bootstrap: false });
    if (config.destination !== "cloud") {
      throw new CliError("Configure destination as cloud first with blyp cloud init.");
    }
    // Exercise the project's SDK without sending a test event to unrelated connectors.
    const { createCloudSender } = requireProject("@blyp/core/cloud");
    const sender = createCloudSender(config);
    sender.send({ level: "info", timestamp: new Date().toISOString(), message: "Hello from Blyp CLI" });
    await sender.flush();
    showNote("Blyp Cloud", "Test event accepted. Open your project logs to see it.");
  },
};
