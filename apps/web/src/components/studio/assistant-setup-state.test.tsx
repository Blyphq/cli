// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { StudioAssistantStatus } from "@/lib/studio";

import { AssistantSetupState } from "./assistant-setup-state";

const missingKey: StudioAssistantStatus = {
  enabled: false,
  provider: "openrouter",
  requestedProvider: null,
  model: null,
  availableModels: [],
  apiKeySource: "missing",
  modelSource: "missing",
  reason: "missing_api_key",
  projectContext: { claudeMdPresent: true, claudeMdPath: null },
};

afterEach(cleanup);

describe("AssistantSetupState", () => {
  it("lists every supported key when no provider is chosen", () => {
    render(<AssistantSetupState status={missingKey} />);

    expect(screen.getByText("OPENAI_API_KEY")).toBeInTheDocument();
    expect(screen.getByText("ANTHROPIC_API_KEY")).toBeInTheDocument();
    expect(screen.getByText("OPENROUTER_API_KEY")).toBeInTheDocument();
  });

  it("names only the chosen provider's key", () => {
    render(
      <AssistantSetupState
        status={{ ...missingKey, provider: "anthropic", requestedProvider: "anthropic" }}
      />,
    );

    expect(screen.getByText("ANTHROPIC_API_KEY")).toBeInTheDocument();
    expect(screen.getByText("BLYP_STUDIO_AI_PROVIDER")).toBeInTheDocument();
    expect(screen.queryByText("OPENAI_API_KEY")).not.toBeInTheDocument();
    expect(screen.queryByText("OPENROUTER_API_KEY")).not.toBeInTheDocument();
  });

  it("explains an unknown provider name", () => {
    render(
      <AssistantSetupState
        status={{ ...missingKey, requestedProvider: "antropic", reason: "invalid_provider" }}
      />,
    );

    expect(screen.getByText("antropic")).toBeInTheDocument();
    expect(screen.getByText("anthropic")).toBeInTheDocument();
  });
});
