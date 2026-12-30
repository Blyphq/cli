import { STUDIO_AI_PROVIDERS } from "@blyp-cli/api/studio/models";
import { Sparkles } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import type { StudioAssistantStatus } from "@/lib/studio";
import { getAssistantStatusLabel } from "@/lib/studio";

import { PanelHeader } from "./panel-header";

interface AssistantSetupStateProps {
  status: StudioAssistantStatus;
}

export function AssistantSetupState({ status }: AssistantSetupStateProps) {
  return (
    <Card size="sm" className="border-dashed">
      <PanelHeader
        title={
          <span className="flex min-w-0 items-center gap-2">
            <Sparkles className="size-4" />
            Assistant
          </span>
        }
        description="AI insights run server-side and stay optional."
        action={
          <Badge variant={status.enabled ? "default" : "secondary"}>
            {getAssistantStatusLabel(status)}
          </Badge>
        }
      />
      <CardContent className="space-y-2 text-xs text-muted-foreground">
        <SetupInstructions status={status} />
        {!status.projectContext.claudeMdPresent ? (
          <p>
            Add a <code>CLAUDE.md</code> for better project context with{" "}
            <code>blyp skills install claude</code>.
          </p>
        ) : null}
        <p>Studio log browsing and filtering will continue to work without AI.</p>
      </CardContent>
    </Card>
  );
}

function SetupInstructions({ status }: AssistantSetupStateProps) {
  if (status.reason === "invalid_provider") {
    return (
      <p>
        <code>BLYP_STUDIO_AI_PROVIDER</code> is set to <code>{status.requestedProvider}</code>.
        Change it to <code>openrouter</code>, <code>openai</code>, or <code>anthropic</code>.
      </p>
    );
  }

  if (status.reason === "missing_api_key" && status.requestedProvider) {
    return (
      <p>
        Studio AI needs an <code>{STUDIO_AI_PROVIDERS[status.provider].apiKeyEnv}</code>. To use
        another provider, change <code>BLYP_STUDIO_AI_PROVIDER</code>.
      </p>
    );
  }

  return (
    <p>
      Studio AI needs an <code>OPENAI_API_KEY</code>, <code>ANTHROPIC_API_KEY</code>, or{" "}
      <code>OPENROUTER_API_KEY</code>. OpenRouter also needs a selected model. The CLI onboarding
      can write these into the target project for you.
    </p>
  );
}
