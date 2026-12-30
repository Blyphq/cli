import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import { generateText, type LanguageModel } from "ai";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";

import { STUDIO_AI_PROVIDERS } from "./models";
import type { StudioAiProvider, StudioAiSummary, StudioAssistantStatus } from "./types";

type TestGenerateTextFn = (input: {
  provider: StudioAiProvider;
  model: string;
  system: string;
  prompt: string;
}) => Promise<{ text: string }>;

let testGenerateText: TestGenerateTextFn | null = null;

export class StudioAssistantDisabledError extends Error {
  constructor(readonly reason: NonNullable<StudioAssistantStatus["reason"]>) {
    super(`Studio AI is not configured: ${reason}`);
    this.name = "StudioAssistantDisabledError";
  }
}

export function getAssistantStatus(ai: StudioAiSummary): StudioAssistantStatus {
  const availableModels = [
    ...new Set([...STUDIO_AI_PROVIDERS[ai.provider].models, ...(ai.model ? [ai.model] : [])]),
  ];

  if (!ai.apiKeyConfigured) {
    return {
      enabled: false,
      provider: ai.provider,
      model: ai.model,
      availableModels,
      apiKeySource: ai.apiKeySource,
      modelSource: ai.modelSource,
      reason: "missing_api_key",
      projectContext: {
        claudeMdPresent: false,
        claudeMdPath: null,
      },
    };
  }

  if (!ai.model) {
    return {
      enabled: false,
      provider: ai.provider,
      model: null,
      availableModels,
      apiKeySource: ai.apiKeySource,
      modelSource: ai.modelSource,
      reason: "missing_model",
      projectContext: {
        claudeMdPresent: false,
        claudeMdPath: null,
      },
    };
  }

  return {
    enabled: true,
    provider: ai.provider,
    model: ai.model,
    availableModels,
    apiKeySource: ai.apiKeySource,
    modelSource: ai.modelSource,
    reason: null,
    projectContext: {
      claudeMdPresent: false,
      claudeMdPath: null,
    },
  };
}

export function createAssistantModel(input: {
  provider: StudioAiProvider;
  apiKey: string;
  model: string;
}): LanguageModel {
  const { apiKey, model } = input;

  switch (input.provider) {
    case "openrouter":
      return createOpenRouter({ apiKey })(model);
    case "openai":
      return createOpenAI({ apiKey })(model);
    case "anthropic":
      return createAnthropic({ apiKey })(model);
  }
}

/** Current Claude models reject requests that set a temperature, and OpenAI reasoning models can too. */
export function assistantTemperature(
  provider: StudioAiProvider,
  temperature: number,
): number | undefined {
  return provider === "openrouter" ? temperature : undefined;
}

export async function generateAssistantText(input: {
  provider: StudioAiProvider;
  apiKey: string;
  model: string;
  system: string;
  prompt: string;
}): Promise<string> {
  if (!input.apiKey.trim()) {
    throw new StudioAssistantDisabledError("missing_api_key");
  }

  if (!input.model.trim()) {
    throw new StudioAssistantDisabledError("missing_model");
  }

  if (testGenerateText) {
    const result = await testGenerateText(input);
    return result.text;
  }

  const result = await generateText({
    model: createAssistantModel(input),
    system: input.system,
    prompt: input.prompt,
    temperature: assistantTemperature(input.provider, 0.2),
  });

  return result.text;
}

export function __setGenerateTextForTests(fn: TestGenerateTextFn | null): void {
  testGenerateText = fn;
}
