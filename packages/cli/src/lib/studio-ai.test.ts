import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { password, select } from "@clack/prompts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ensureStudioAiSetup } from "./studio-ai.js";

vi.mock("@clack/prompts", () => ({
  cancel: vi.fn(),
  isCancel: () => false,
  password: vi.fn(),
  select: vi.fn(),
}));

let projectDir: string;

beforeEach(async () => {
  for (const name of [
    "BLYP_STUDIO_AI_PROVIDER",
    "OPENROUTER_API_KEY",
    "OPENROUTER_MODEL",
    "OPENAI_API_KEY",
    "ANTHROPIC_API_KEY",
  ]) {
    vi.stubEnv(name, undefined);
  }

  projectDir = await mkdtemp(path.join(os.tmpdir(), "blyp-studio-ai-setup-"));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
  await rm(projectDir, { recursive: true, force: true });
});

const writeProjectEnv = (...lines: string[]) =>
  writeFile(path.join(projectDir, ".env"), `${lines.join("\n")}\n`);
const readProjectEnv = () => readFile(path.join(projectDir, ".env"), "utf8");

describe("studio AI setup", () => {
  it.each(["OPENAI_API_KEY", "ANTHROPIC_API_KEY"])("asks nothing when %s is set", async (keyName) => {
    await writeProjectEnv(`${keyName}=test-key`);

    await ensureStudioAiSetup(projectDir);

    expect(select).not.toHaveBeenCalled();
    expect(password).not.toHaveBeenCalled();
  });

  it("asks once which provider to use when both keys are set", async () => {
    await writeProjectEnv("OPENAI_API_KEY=test-key", "ANTHROPIC_API_KEY=test-key");
    vi.mocked(select).mockResolvedValueOnce("anthropic");

    await ensureStudioAiSetup(projectDir);
    await ensureStudioAiSetup(projectDir);

    expect(select).toHaveBeenCalledTimes(1);
    expect(password).not.toHaveBeenCalled();
    expect(await readProjectEnv()).toBe(
      "OPENAI_API_KEY=test-key\nANTHROPIC_API_KEY=test-key\n\nBLYP_STUDIO_AI_PROVIDER=anthropic\n",
    );
  });

  it("asks for a provider and its key when no key is set", async () => {
    vi.mocked(select).mockResolvedValueOnce("anthropic");
    vi.mocked(password).mockResolvedValueOnce("new-key");

    await ensureStudioAiSetup(projectDir);

    expect(await readProjectEnv()).toBe("ANTHROPIC_API_KEY=new-key\n");
  });

  it("keeps a saved key out of the environment that Studio inherits", async () => {
    vi.mocked(select).mockResolvedValueOnce("anthropic");
    vi.mocked(password).mockResolvedValueOnce("new-key");

    await ensureStudioAiSetup(projectDir);

    expect(process.env.ANTHROPIC_API_KEY).toBeUndefined();
  });

  it("still asks for a model when OpenRouter is chosen", async () => {
    vi.mocked(select).mockResolvedValueOnce("openrouter").mockResolvedValueOnce("openai/gpt-5.4");
    vi.mocked(password).mockResolvedValueOnce("new-key");

    await ensureStudioAiSetup(projectDir);

    expect(await readProjectEnv()).toContain("OPENROUTER_API_KEY=new-key");
    expect(await readProjectEnv()).toContain("OPENROUTER_MODEL=openai/gpt-5.4");
  });

  it("prefers OpenRouter without asking when its key and model are set", async () => {
    await writeProjectEnv(
      "OPENAI_API_KEY=test-key",
      "ANTHROPIC_API_KEY=test-key",
      "OPENROUTER_API_KEY=test-key",
      "OPENROUTER_MODEL=openai/gpt-5.4",
    );

    await ensureStudioAiSetup(projectDir);

    expect(select).not.toHaveBeenCalled();
  });

  it("asks for the chosen provider's key when it is missing", async () => {
    await writeProjectEnv("OPENAI_API_KEY=test-key", "BLYP_STUDIO_AI_PROVIDER=anthropic");
    vi.mocked(password).mockResolvedValueOnce("new-key");

    await ensureStudioAiSetup(projectDir);

    expect(select).not.toHaveBeenCalled();
    expect(await readProjectEnv()).toContain("ANTHROPIC_API_KEY=new-key");
  });

  it("rejects an unknown provider name", async () => {
    await writeProjectEnv("OPENAI_API_KEY=test-key", "BLYP_STUDIO_AI_PROVIDER=claude");

    await expect(ensureStudioAiSetup(projectDir)).rejects.toThrow(
      "BLYP_STUDIO_AI_PROVIDER must be one of: openrouter, openai, anthropic.",
    );
  });
});
