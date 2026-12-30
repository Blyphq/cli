import { describe, expect, it } from "vitest";

import {
  formatDuration,
  getAiProviderLabel,
  getAssistantStatusLabel,
  shouldShowProjectContextAdvisory,
  type StudioAssistantStatus,
} from "./studio";

const configuredStatus: StudioAssistantStatus = {
  enabled: true,
  provider: "openrouter",
  requestedProvider: null,
  model: "openai/gpt-5.4",
  availableModels: ["openai/gpt-5.4"],
  apiKeySource: "process-env",
  modelSource: "process-env",
  reason: null,
  projectContext: {
    claudeMdPresent: false,
    claudeMdPath: null,
  },
};

describe("studio assistant status helpers", () => {
  it("labels missing AI configuration states", () => {
    expect(
      getAssistantStatusLabel({
        ...configuredStatus,
        enabled: false,
        reason: "missing_api_key",
      }),
    ).toBe("Missing AI API key");

    expect(
      getAssistantStatusLabel({
        ...configuredStatus,
        enabled: false,
        reason: "missing_model",
      }),
    ).toBe("Missing AI model");

    expect(
      getAssistantStatusLabel({
        ...configuredStatus,
        enabled: false,
        reason: "invalid_provider",
      }),
    ).toBe("Unknown AI provider");
  });

  it("names the AI provider only when a key or setting selects it", () => {
    const ai = {
      provider: "anthropic",
      requestedProvider: null,
      apiKeyConfigured: true,
      apiKeySource: "project-env",
      model: "claude-sonnet-5-6",
      modelSource: "default",
      enabled: true,
    } as const;

    expect(getAiProviderLabel(ai)).toBe("anthropic");
    expect(
      getAiProviderLabel({ ...ai, requestedProvider: "anthropic", apiKeyConfigured: false }),
    ).toBe("anthropic");
    expect(getAiProviderLabel({ ...ai, provider: "openrouter", apiKeyConfigured: false })).toBeNull();
  });

  it("shows the CLAUDE.md advisory only when AI is enabled and project context is missing", () => {
    expect(shouldShowProjectContextAdvisory(configuredStatus)).toBe(true);
    expect(
      shouldShowProjectContextAdvisory({
        ...configuredStatus,
        projectContext: {
          claudeMdPresent: true,
          claudeMdPath: "/project/CLAUDE.md",
        },
      }),
    ).toBe(false);
    expect(
      shouldShowProjectContextAdvisory({
        ...configuredStatus,
        enabled: false,
        reason: "missing_api_key",
      }),
    ).toBe(false);
  });
});

describe("formatDuration", () => {
  it("normalizes rounded minute-second output", () => {
    expect(formatDuration(119_600)).toBe("2m 0s");
  });
});
