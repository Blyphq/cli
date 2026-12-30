import type { StudioAiProvider } from "./types";

interface StudioAiProviderInfo {
  apiKeyEnv: string;
  modelEnv: string;
  models: readonly string[];
  /** Used when no model is configured. OpenRouter has none, so the CLI asks for one. */
  defaultModel: string | null;
  titleModel: string;
}

/** Listed in the order Studio looks for a key. Keep in sync with `packages/cli/src/lib/studio-ai.ts`. */
export const STUDIO_AI_PROVIDERS: Record<StudioAiProvider, StudioAiProviderInfo> = {
  openrouter: {
    apiKeyEnv: "OPENROUTER_API_KEY",
    modelEnv: "OPENROUTER_MODEL",
    models: [
      "x-ai/grok-4.20-beta",
      "google/gemini-3-flash-preview",
      "anthropic/claude-sonnet-4.6",
      "openai/gpt-5.4",
      "google/gemini-3.1-pro-preview",
      "minimax/minimax-m2.5",
      "z-ai/glm-5",
    ],
    defaultModel: null,
    titleModel: "x-ai/grok-4.1-fast",
  },
  openai: {
    apiKeyEnv: "OPENAI_API_KEY",
    modelEnv: "OPENAI_MODEL",
    models: ["gpt-6.2-sol", "gpt-6.3-astra", "gpt-6.1-terra", "gpt-6-luna"],
    defaultModel: "gpt-6.2-sol",
    titleModel: "gpt-6-luna",
  },
  anthropic: {
    apiKeyEnv: "ANTHROPIC_API_KEY",
    modelEnv: "ANTHROPIC_MODEL",
    models: ["claude-sonnet-5-6", "claude-opus-5-6", "claude-fable-5-2", "claude-haiku-5-5"],
    defaultModel: "claude-sonnet-5-6",
    titleModel: "claude-haiku-5-5",
  },
};

export function isStudioAiProvider(value: string): value is StudioAiProvider {
  return Object.hasOwn(STUDIO_AI_PROVIDERS, value);
}
