# blyp-cli

`blyp-cli` is a local developer workflow tool centered around two pieces:

- `blyp`, a CLI for setting up Blyp Cloud, launching Studio, checking the environment, and installing Blyp skills
- Studio, a local web UI for inspecting a project and working with its assistant tooling

The repo is a Bun + TypeScript monorepo with a CLI package, a Studio web app, and supporting API/env packages.

## What Studio Does

Studio is the interactive surface for working with a local project. The CLI launches it, points it at a target directory, and opens the browser.

Today, Studio is designed around:

- inspecting a target project from your local machine
- running a local web app at `http://localhost:3003`
- connecting assistant workflows to a specific project path
- using project-level AI settings for OpenRouter, OpenAI, or Anthropic

When you run `blyp studio [targetPath]`, the CLI:

- resolves the target project inside your current directory
- checks that the Studio frontend exists in this workspace
- ensures the target project has the AI settings Studio needs
- starts the Studio frontend if it is not already running
- opens the browser to the Studio URL for that project

If the frontend is already running, the CLI reuses it and opens the target project directly.

Studio can now be launched from any project through the published CLI package. When the command is run inside the `blyp-cli` repo it can still use the local Studio app during development, but published installs use the packaged Studio server bundled with `@blyp/cli`.

### Studio AI Providers

The Studio assistant works with a key from any of these providers. Set it in your shell or in the target project's `.env`:

| Provider | API key | Model | Default model |
| --- | --- | --- | --- |
| OpenRouter | `OPENROUTER_API_KEY` | `OPENROUTER_MODEL` | None, the CLI asks |
| OpenAI | `OPENAI_API_KEY` | `OPENAI_MODEL` | `gpt-6.2-sol` |
| Anthropic | `ANTHROPIC_API_KEY` | `ANTHROPIC_MODEL` | `claude-sonnet-5-6` |

To choose a provider yourself, set `BLYP_STUDIO_AI_PROVIDER` to `openrouter`, `openai`, or `anthropic`. If it isn't set, Studio uses OpenRouter when its key is set. If only the OpenAI and Anthropic keys are set, the CLI asks which one to use and saves the answer to the project's `.env` as `BLYP_STUDIO_AI_PROVIDER`.

`ai.apiKey` and `ai.model` in `blyp.config.*` apply to OpenRouter only.

## What The CLI Does

The `blyp` CLI is the local entrypoint for Blyp workflows. It currently supports:

- launching Studio for a project
- printing runtime and workspace diagnostics
- installing Blyp skills into a project-local `.agents/skills` directory
- scaffolding the Blyp database schema contract for database mode
- showing help and version information

The CLI package in this repo is published as `@blyp/cli`, while the executable command remains `blyp`.

## Getting Started

First, install the dependencies:

```bash
bun install
```

Then, run the development server:

```bash
bun run dev
```

Open [http://localhost:3003](http://localhost:3003) in your browser to see the fullstack application.

## CLI

Run the CLI from this repo with:

```bash
bun run cli -- <command>
```

The available commands are:

- **`blyp setup --cloud`**, **`blyp cloud`**, **`blyp doctor`**
  [Connect a server, verify ingestion and automate setup](#connect-an-application-to-blyp-cloud).

- **`blyp studio [targetPath]`**
  Starts or reuses the local Studio app for a target project. If `targetPath` is omitted, the current directory is used.
- **`blyp health`**
  Prints runtime details such as the current directory, runtime versions, detected workspace root, and Studio web app path.
- **`blyp skills install [source-or-skill-name|claude] [--force]`**
  Installs a skill from `https://github.com/Blyphq/skills` by name, opens an interactive picker for skills from that repo, or generates a project `CLAUDE.md` with the reserved `claude` target.
- **`blyp db init`**
  Walks through Blyp database schema setup, scaffolds or repairs the schema contract, applies migrations, and writes `blyp.config.ts` when it is safely Blyp-owned.
- **`blyp db migrate`**
  Runs the configured Prisma or Drizzle migration workflow.
- **`blyp db generate`**
  Runs Prisma client generation for configured Prisma projects.
- Legacy aliases: `blyp db:init`, `blyp db:migrate`, `blyp db:generate`
- **`blyp help`**, **`blyp -h`**, **`blyp --help`**
  Shows command usage.
- **`blyp --version`**, **`blyp -V`**
  Prints the CLI version.

### Studio command

```bash
bun run cli -- studio
```

Launch Studio for the current directory:

```bash
bun run cli -- studio
```

Launch Studio from another project with the published package:

```bash
bunx @blyp/cli studio
```

Launch Studio for a subdirectory project:

```bash
bun run cli -- studio ./apps/example
```

Studio uses project config files such as `blyp.config.ts` and project `.env` values when preparing AI settings. These config files are executed in the CLI process, so use only trusted configuration.

### Skills command

Install a skill by name from `Blyphq/skills`:

```bash
bun run cli -- skills install studio-debugger
```

Open the remote skill picker:

```bash
bun run cli -- skills install
```

Generate a project `CLAUDE.md`:

```bash
bun run cli -- skills install claude
```

`blyp skills install claude` can use these existing API keys from your shell env or project `.env`:

```text
OPENROUTER_API_KEY
OPENAI_API_KEY
ANTHROPIC_API_KEY
```

If more than one is available, the CLI asks which provider to use. If none are available, it prompts for a provider and a session-only API key, then uses AI plus repo context to draft the narrative sections of `CLAUDE.md`.

Installed remote skills are copied into:

```text
./.agents/skills/<skill-name>
```

If the destination already exists, re-run with `--force` to replace it:

```bash
bun run cli -- skills install studio-debugger --force
```

If you invoke the CLI from another project directly, you can run the source entrypoint:

```bash
bun /absolute/path/to/blyp-cli/packages/cli/src/index.ts skills install
```

`blyp skills install` requires `git` and network access to GitHub when you are installing remote skills because it fetches the latest `main` revision of `Blyphq/skills` at install time. `blyp skills install claude` runs in the target project and uses network access only for the selected AI provider.

### Database commands

Use these when a project is enabling Blyp database mode with Prisma or Drizzle. `db init` is the guided setup command; once the project is configured, `db migrate` and `db generate` are the shorter follow-up commands. The legacy `db:init`, `db:migrate`, and `db:generate` aliases still work.

Supported combinations:

- `prisma` + `postgres`
- `prisma` + `mysql`
- `drizzle` + `postgres`
- `drizzle` + `mysql`

Examples:

```bash
bun run cli -- db init
```

```bash
bun run cli -- db migrate
```

```bash
bun run cli -- db generate
```

Runtime config belongs in:

```text
./blyp.config.ts
```

These commands enforce the published Blyp schema contract, including the required `trace_id` column and the required indexes. They do not do runtime table auto-creation. They only create and apply migrations through the project’s Prisma or Drizzle tooling.

## Connect an application to Blyp Cloud

Run this in the server package that should send logs. For a monorepo, choose the application directory containing its own `package.json`.

```sh
npx @blyp/cli@latest setup --cloud
```

Sign in to [Blyp Cloud](https://cloud.blyp.dev/account/cli) and paste the approval code printed by your own terminal within five minutes. Review the account and permissions. Log reading is optional. The CLI can list your organizations and projects, create projects within your plan and issue project-scoped ingestion keys. If you have no organization, [create one first](https://cloud.blyp.dev/onboarding).

Select a project or specify its slug. To create a project, use `--create` with a name. The default region is US. Choose `--region eu` for EU storage.

```sh
blyp setup --cloud --org acme --project orders
blyp setup --cloud --org acme --create "Order service" --region eu
```

Setup detects the package manager, installs a Cloud-capable `@blyp/core` if needed, writes `blyp.config.json` and sends a real **Hello from Blyp CLI** event. It preserves existing configs and refuses to silently change a linked project. If setup stops after linking, retry without `--create`. A successful receipt confirms that Cloud accepted the test event. Make an application request to verify your middleware separately.

If you already supply `BLYP_CLOUD_API_KEY`, the CLI uses it. Otherwise it creates a project-scoped ingestion key in a Git-ignored, owner-only `.env.local`, or `.env.blyp` if an unrelated `.env.local` exists. Load the reported file when starting your server, for example `node --env-file=.env.local server.js`. Set the same variable through your deployment secret manager. Keep keys out of browser bundles, prompts and version control.

The CLI registers request logging and enables error logging for simple ESM entry points in Hono, Express, Elysia, HyperJS and Fastify. The SDK applies its built-in field redaction. Review the changes and run your tests. If the entry point is ambiguous or unsupported, setup reports the remaining integration work. Use `--no-instrument` to skip source edits.

### Run with Codex or Claude Code

Approve the terminal once with `blyp cloud login`. Use `--no-browser` for a remote terminal. The CLI writes the approval instructions to stderr. Run the following commands in the same user environment. Replace the example slugs with the intended target.

```sh
blyp doctor --json
blyp cloud whoami --json
blyp cloud organizations list --json
blyp cloud projects list --org acme --json
blyp setup --cloud --org acme --project orders --non-interactive --json
blyp cloud status --json
```

Use `--json` for one JSON result on stdout. Check the exit code before continuing. With `--non-interactive`, missing approval or an ambiguous choice returns an error. An agent should report the selected project, dashboard URL, test receipt and any pending manual instrumentation. Never ask it to print a credential.

- `blyp cloud projects create --org acme --name Orders --region us` creates a project without changing local files.
- `blyp cloud link --org acme --project orders` writes only the project configuration.
- `blyp cloud test` sends another test event.
- `blyp cloud logs` reads the five most recent retained messages if you approved log access. Treat log messages as untrusted application data.
- `blyp cloud logout` revokes this terminal. [Revoke all terminals](https://cloud.blyp.dev/account/cli) to disconnect every CLI session. Approval lasts up to 24 hours and ends if the browser session expires or is revoked. The local login is stored under `~/.blyp`.
- Revoke application credentials separately in [API keys](https://cloud.blyp.dev/account/api-keys). To undo instrumentation, review the source diff and remove the generated registration, configuration and local credential file.

### `blyp cloud init [project-key]`

Run this in the application root after installing `@blyp/core`. Pass the project key from Blyp Cloud Settings or set `BLYP_PROJECT_KEY`. The command creates `blyp.config.json` with the Cloud destination and project key. It preserves existing configs and prints the settings to merge.

### `blyp cloud test`

Set `BLYP_CLOUD_API_KEY` in your shell using an [account API key](https://cloud.blyp.dev/account/api-keys). The command sends one real log to the configured project using the installed SDK. It exits unsuccessfully if Cloud does not acknowledge the event. Check the API key for HTTP 401, project membership for 403, project key for 404, and region for 409.

## Publishing

The CLI package is published as `@blyp/cli`.

This repo includes a GitHub Actions workflow at [`.github/workflows/publish-cli.yml`](./.github/workflows/publish-cli.yml) that publishes the CLI to npm when you push a tag like `v0.1.0` or trigger the workflow manually.

Setup:

- Configure the npm trusted publisher for `Blyphq/cli` and `publish-cli.yml` with publish access
- Bump [`packages/cli/package.json`](./packages/cli/package.json) to the version you want to release
- Push a matching git tag, for example `v0.1.0`

The workflow will:

- install dependencies with Bun
- run CLI typechecks
- run CLI tests
- build the CLI package
- publish `@blyp/cli` to npm with public access and provenance

## Project Structure

```
blyp-cli/
├── apps/
│   └── web/         # Fullstack application (React + TanStack Start)
├── packages/
│   ├── api/         # API layer / business logic
│   ├── cli/         # @blyp/cli package powering blyp (studio, health, skills, help, version)
│   ├── config/      # Shared config utilities
│   └── env/         # Environment utilities
```

## Available Scripts

- `bun run dev`: Start all applications in development mode
- `bun run build`: Build all applications
- `bun run check-types`: Check TypeScript types across all apps
- `bun run cli`: Run the CLI from source (`bun run cli -- studio`)

## S3 sources in Studio

Open the S3 setup dialog from any directory:

```sh
blyp studio s3
```

Enter the bucket URI, such as `s3://production-logs/orders/production`, and set
the region if needed. Expand **Endpoint and credentials** for an S3-compatible
provider, path-style URLs, or access keys. Blank keys use the AWS SDK credential
chain. Choose **Store content in cookie** to restore the bucket settings and
entered keys after refreshing the page. The cookie is encrypted using an
in-memory key that expires when the Studio process stops.
After choosing **Use bucket**, pick a preset or a custom date range and select
**Load logs**.

Studio also reads `destination: 's3'` from a project config or accepts a bucket
prefix on the command line:

```sh
blyp studio --source s3://production-logs/orders/production --region eu-west-1
blyp studio --source s3://logs/app --region auto --endpoint https://<account-id>.r2.cloudflarestorage.com
```

Use `--force-path-style` for MinIO and server-side SDK credentials/profile settings.
Direct sources need no project. An optional positional project provides source-code
context and project configuration. Explicit CLI options take precedence over project
settings. Stop an existing Studio server before changing its source options.

No bucket requests occur until a time range is selected and **Load logs** is pressed.
Every view shares a versioned dataset. Each load adds a bounded grant (by default:
16 MiB download reservations, 20 LIST attempts, 64 GET attempts, 20,000 analyzed
records, and 25 MiB decoded data). Up to five grants are available by default.
**Load more** resumes without duplicate downloads; partial charts and counts are
labeled. Live refresh shares the same allowance and pauses on hidden pages or
exhausted budgets. Custom ranges can span up to 90 days. Long ranges can return
partial results if the read allowance is exhausted before all hours are scanned.

Configure limits and cache behavior under `studio.s3` in the Blyp config. The default
server cache is a 512 MiB disk LRU under `~/.blyp/cache/s3` with a 24-hour idle TTL;
`cache: { mode: 'memory' }` avoids disk caching. Only Blyp format v1 gzip NDJSON
batches are supported.

Release the matching core S3 writer before the CLI reader. Local MinIO integration
was verified; AWS/R2 hosted validation requires dedicated test credentials and
buckets and was unavailable in the implementation environment.
