import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { __setGenerateTextForTests, generateAssistantText } from "./assistant-provider";
import { discoverStudioConfig, resolveStudioAiCredentials } from "./config";
import { resolveStudioProject } from "./project";
import { generateStudioChatTitle, getStudioAssistantStatus } from "./service";

let projectDir: string;

beforeEach(async () => {
  for (const name of [
    "BLYP_STUDIO_AI_PROVIDER",
    "OPENROUTER_API_KEY",
    "OPENROUTER_MODEL",
    "OPENAI_API_KEY",
    "OPENAI_MODEL",
    "ANTHROPIC_API_KEY",
    "ANTHROPIC_MODEL",
  ]) {
    vi.stubEnv(name, undefined);
  }

  projectDir = await mkdtemp(path.join(os.tmpdir(), "blyp-studio-ai-"));
  await writeFile(path.join(projectDir, "package.json"), JSON.stringify({ name: "demo" }));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  __setGenerateTextForTests(null);
  await rm(projectDir, { recursive: true, force: true });
});

const writeProjectEnv = (...lines: string[]) =>
  writeFile(path.join(projectDir, ".env"), `${lines.join("\n")}\n`);

async function resolveCredentials(directory: string) {
  const project = await resolveStudioProject(directory);

  return resolveStudioAiCredentials(await discoverStudioConfig(project), project.absolutePath);
}

describe("studio AI provider", () => {
  it.each([
    {
      provider: "openai",
      keyName: "OPENAI_API_KEY",
      models: ["gpt-6.2-sol", "gpt-6.3-astra", "gpt-6.1-terra", "gpt-6-luna"],
    },
    {
      provider: "anthropic",
      keyName: "ANTHROPIC_API_KEY",
      models: ["claude-sonnet-5-6", "claude-opus-5-6", "claude-fable-5-2", "claude-haiku-5-5"],
    },
  ])("works with only $keyName", async ({ provider, keyName, models }) => {
    await writeProjectEnv(`${keyName}=test-key`);

    expect(await getStudioAssistantStatus(projectDir)).toMatchObject({
      enabled: true,
      provider,
      model: models[0],
      modelSource: "default",
      availableModels: models,
      apiKeySource: "project-env",
      reason: null,
    });
  });

  it.each([
    { keyName: "OPENAI_API_KEY", modelName: "OPENAI_MODEL" },
    { keyName: "ANTHROPIC_API_KEY", modelName: "ANTHROPIC_MODEL" },
  ])("uses $modelName over the default model", async ({ keyName, modelName }) => {
    await writeProjectEnv(`${keyName}=test-key`, `${modelName}=custom-model`);

    const status = await getStudioAssistantStatus(projectDir);

    expect(status).toMatchObject({ model: "custom-model", modelSource: "project-env" });
    expect(status.availableModels).toContain("custom-model");
  });

  it("keeps using OpenRouter when its key is set next to other keys", async () => {
    await writeProjectEnv(
      "ANTHROPIC_API_KEY=test-key",
      "OPENAI_API_KEY=test-key",
      "OPENROUTER_API_KEY=test-key",
      "OPENROUTER_MODEL=openai/gpt-5.4",
    );

    expect(await getStudioAssistantStatus(projectDir)).toMatchObject({
      enabled: true,
      provider: "openrouter",
      model: "openai/gpt-5.4",
      availableModels: [
        "x-ai/grok-4.20-beta",
        "google/gemini-3-flash-preview",
        "anthropic/claude-sonnet-4.6",
        "openai/gpt-5.4",
        "google/gemini-3.1-pro-preview",
        "minimax/minimax-m2.5",
        "z-ai/glm-5",
      ],
    });
  });

  it("does not send OpenRouter settings from the config file to another provider", async () => {
    await writeProjectEnv("ANTHROPIC_API_KEY=test-key");
    await writeFile(
      path.join(projectDir, "blyp.config.json"),
      JSON.stringify({ ai: { model: "openai/gpt-5.4" } }),
    );

    expect(await getStudioAssistantStatus(projectDir)).toMatchObject({
      provider: "anthropic",
      model: "claude-sonnet-5-6",
    });
  });

  it("lets BLYP_STUDIO_AI_PROVIDER choose between several keys", async () => {
    await writeProjectEnv(
      "OPENAI_API_KEY=test-key",
      "ANTHROPIC_API_KEY=test-key",
      "BLYP_STUDIO_AI_PROVIDER=anthropic",
    );

    expect(await getStudioAssistantStatus(projectDir)).toMatchObject({
      enabled: true,
      provider: "anthropic",
    });
  });

  it("reports the chosen provider's missing key instead of using another provider", async () => {
    await writeProjectEnv("OPENAI_API_KEY=test-key", "BLYP_STUDIO_AI_PROVIDER=anthropic");

    expect(await getStudioAssistantStatus(projectDir)).toMatchObject({
      enabled: false,
      provider: "anthropic",
      reason: "missing_api_key",
    });
  });

  it("reports an unknown provider name instead of using another provider", async () => {
    await writeProjectEnv("OPENAI_API_KEY=test-key", "BLYP_STUDIO_AI_PROVIDER=antropic");

    expect(await getStudioAssistantStatus(projectDir)).toMatchObject({
      enabled: false,
      requestedProvider: "antropic",
      reason: "invalid_provider",
    });
  });

  it("prefers a shell key over the project's own key", async () => {
    vi.stubEnv("OPENAI_API_KEY", "shell-key");
    await writeProjectEnv("OPENAI_API_KEY=project-key");

    expect(await resolveCredentials(projectDir)).toMatchObject({ apiKey: "shell-key" });
  });

  it.each(["OPENROUTER_API_KEY", "ANTHROPIC_API_KEY"])(
    "does not use AI settings from a project opened earlier when this one has %s",
    async (keyName) => {
      const otherDir = path.join(projectDir, "other");
      await mkdir(otherDir);
      await writeFile(path.join(otherDir, "package.json"), JSON.stringify({ name: "other" }));
      await writeFile(path.join(otherDir, "blyp.config.ts"), "export default {};\n");
      await writeFile(
        path.join(otherDir, ".env"),
        "OPENROUTER_API_KEY=other-key\nOPENAI_API_KEY=other-key\nBLYP_STUDIO_AI_PROVIDER=openai\n",
      );
      await writeProjectEnv(`${keyName}=own-key`);
      const before = await resolveCredentials(projectDir);

      expect(await resolveCredentials(otherDir)).toMatchObject({
        provider: "openai",
        apiKey: "other-key",
      });
      expect(await resolveCredentials(projectDir)).toEqual(before);
      expect(before.apiKey).toBe("own-key");
    },
  );

  it("writes chat titles with a model from the active provider", async () => {
    await writeProjectEnv("ANTHROPIC_API_KEY=test-key");
    const generateText = vi.fn(async () => ({ text: "Failed checkout" }));
    __setGenerateTextForTests(generateText);

    expect(await generateStudioChatTitle({ projectPath: projectDir, prompt: "What failed?" })).toEqual({
      title: "Failed checkout",
    });
    expect(generateText).toHaveBeenCalledWith(
      expect.objectContaining({ provider: "anthropic", model: "claude-haiku-5-5" }),
    );
  });

  it.each([
    { provider: "openai", host: "api.openai.com", sendsTemperature: false },
    { provider: "anthropic", host: "api.anthropic.com", sendsTemperature: false },
    { provider: "openrouter", host: "openrouter.ai", sendsTemperature: true },
  ] as const)("sends $provider requests to $host", async ({ provider, host, sendsTemperature }) => {
    const fetchMock = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
      Response.json({ error: { message: "stop here" } }, { status: 400 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      generateAssistantText({
        provider,
        apiKey: "test-key",
        model: "some-future-model",
        system: "system",
        prompt: "prompt",
      }),
    ).rejects.toThrow();

    const [url, init] = fetchMock.mock.calls[0]!;
    const body = JSON.parse(String(init?.body));

    expect(new URL(String(url)).host).toBe(host);
    expect(body.model).toBe("some-future-model");
    expect("temperature" in body).toBe(sendsTemperature);
  });
});
