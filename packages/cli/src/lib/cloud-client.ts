import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { openBrowser } from "./browser.js";
import { CliError } from "./errors.js";

export interface Identity {
  email: string;
  expiresAt: string;
  logs: boolean;
}
export interface Organization {
  slug: string;
  name: string;
}
export interface Project extends Organization {
  dataRegion: "US" | "EU";
  projectKey: string;
}

export function cloudOrigin() {
  const url = new URL(process.env.BLYP_CLOUD_URL || "https://api.blyp.dev");
  if (
    url.origin !== "https://api.blyp.dev" &&
    !(
      ["http:", "https:"].includes(url.protocol) &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    )
  ) {
    throw new CliError(
      "Management requires the Blyp Cloud API or a loopback development server.",
    );
  }
  return url.origin;
}

export function dashboard() {
  return cloudOrigin() === "https://api.blyp.dev"
    ? "https://cloud.blyp.dev"
    : "http://localhost:4457";
}

function authFile() {
  const name = createHash("sha256").update(cloudOrigin()).digest("hex");
  return join(homedir(), ".blyp", name + ".json");
}

async function savedToken(): Promise<string | undefined> {
  try {
    const saved = JSON.parse(await readFile(authFile(), "utf8"));
    if (Date.parse(saved.expiresAt) > Date.now()) return saved.token;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT")
      throw new CliError("Cannot read Blyp login. Check ~/.blyp.");
  }
  return undefined;
}

export class LoginRequired extends CliError {
  constructor() {
    super("Run blyp cloud login and approve this terminal in your browser.");
  }
}

export async function rpc<T>(
  action: string,
  input: object = {},
  token?: string,
): Promise<T> {
  const bearer = token ?? (await savedToken());
  if (!bearer) throw new LoginRequired();
  const response = await fetch(cloudOrigin() + "/api/cli", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(15000),
    headers: {
      Authorization: "Bearer " + bearer,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ ...input, action }),
  });
  if (response.status === 401) throw new LoginRequired();
  const result = (await response.json().catch(() => null)) as {
    error?: string;
  } | null;
  if (!response.ok || !result)
    throw new CliError(
      result?.error ?? "Cloud request failed (HTTP " + response.status + ").",
    );
  return result as T;
}

export async function login(
  nonInteractive: boolean,
  noBrowser = false,
): Promise<Identity> {
  try {
    return await rpc<Identity>("whoami");
  } catch (error) {
    if (!(error instanceof LoginRequired) || nonInteractive) throw error;
  }
  const issued = Date.now();
  const token = issued + "." + randomBytes(32).toString("hex");
  const code = issued + "." + createHash("sha256").update(token).digest("hex");
  const url = dashboard() + "/account/cli";
  console.error(
    "Approve at " +
      url +
      " within five minutes. Paste this approval code:\n" +
      code,
  );
  if (!noBrowser) await openBrowser(url).catch(() => undefined);
  while (Date.now() - issued < 300000) {
    await wait(3000);
    let identity: Identity;
    try {
      identity = await rpc<Identity>("whoami", {}, token);
    } catch (error) {
      if (error instanceof LoginRequired) continue;
      throw error;
    }
    await mkdir(join(homedir(), ".blyp"), { recursive: true, mode: 0o700 });
    const tmp = authFile() + "." + randomBytes(8).toString("hex");
    await writeFile(
      tmp,
      JSON.stringify({ token, expiresAt: identity.expiresAt }),
      { flag: "wx", mode: 0o600 },
    );
    await rename(tmp, authFile());
    return identity;
  }
  throw new CliError("Approval timed out. Restart blyp cloud login.");
}

export async function logout() {
  try {
    await rpc("logout");
  } catch (err) {
    if (!(err instanceof LoginRequired)) throw err;
  }
  await rm(authFile(), { force: true });
  return { loggedOut: true };
}
