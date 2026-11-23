import { S3SourcePanel } from "./s3-source-panel";
import { S3SetupDialog, type S3SetupConnection } from "./s3-setup-dialog";
import { useEffect, useState, type ComponentProps } from "react";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";

import { BackgroundJobDetailPanel } from "@/components/studio/background-job-detail-panel";
import { BackgroundJobsView } from "@/components/studio/background-jobs-view";
import { AgentTaskDetailPanel } from "@/components/studio/agent-task-detail-panel";
import { AgentsView } from "@/components/studio/agents-view";
import { ErrorsView } from "@/components/studio/errors-view";
import { AuthView } from "@/components/studio/auth-view";
import { AssistantSheet } from "@/components/studio/assistant-sheet";
import { DatabaseView } from "@/components/studio/database-view";
import { EmptyState } from "@/components/studio/empty-state";
import { ErrorDetailPanel } from "@/components/studio/error-detail-panel";
import { ErrorState } from "@/components/studio/error-state";
import { GroupDetailPanel } from "@/components/studio/group-detail-panel";
import { HttpView } from "@/components/studio/http-view";
import { LogDetailPanel } from "@/components/studio/log-detail-panel";
import { LogFilesPanel } from "@/components/studio/log-files-panel";
import { LogList } from "@/components/studio/log-list";
import { ProjectConfigPanel } from "@/components/studio/project-config-panel";
import { OverviewView } from "@/components/studio/overview-view";
import { PaymentsView } from "@/components/studio/payments-view";
import { SectionNavPanel } from "@/components/studio/section-nav-panel";
import { PanelSkeleton } from "@/components/studio/studio-skeletons";
import { ProjectSwitcher } from "@/components/studio/project-switcher";
import { StudioToolbar } from "@/components/studio/studio-toolbar";
import { AppSidebar } from "@/components/app-sidebar";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { useAssistantChat } from "@/hooks/use-assistant-chat";
import {
  useErrorSessionState,
  DEFAULT_FILTERS,
  DEFAULT_HTTP_UI,
  useStudioFiltersAndSelection,
  useSyncErrorSelectionFromEntries,
  useSyncSelectionFromEntries,
} from "@/hooks";
import { useStudioData } from "@/hooks";
import {
  isAuthSection,
  isAgentsSection,
  isBackgroundSection,
  isDatabaseSection,
  isErrorsSection,
  isHttpSection,
  isOverviewSection,
  isProjectConfigSection,
  isPaymentsSection,
} from "@/lib/studio";
import { formatDurationMs } from "@/lib/studio";
import { useTRPCClient } from "@/utils/trpc";

function StudioSectionNavigation(props: ComponentProps<typeof SectionNavPanel>) {
  const { setOpenMobile } = useSidebar();

  return (
    <SectionNavPanel
      {...props}
      onSelect={(section) => {
        props.onSelect(section);
        setOpenMobile(false);
      }}
    />
  );
}

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const current = mounted ? resolvedTheme : undefined;

  return (
    <div
      role="radiogroup"
      aria-label="Theme"
      className="flex h-8 shrink-0 items-center gap-0.5 rounded-full border border-border bg-muted/60 p-0.5"
    >
      {(
        [
          { value: "light", label: "Light theme", icon: <Sun /> },
          { value: "dark", label: "Dark theme", icon: <Moon /> },
        ] as const
      ).map((option) => {
        const active = current === option.value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={option.label}
            onClick={() => setTheme(option.value)}
            className={cn(
              "grid size-6 place-items-center rounded-full outline-none transition-[background-color,color,box-shadow] duration-200 focus-visible:ring-2 focus-visible:ring-ring/50 [&>svg]:size-3.5",
              active
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {option.icon}
          </button>
        );
      })}
    </div>
  );
}

function StreamingIndicator({ active }: { active: boolean }) {
  return (
    <span
      aria-hidden
      className="grid shrink-0 grid-cols-3 gap-[1.5px]"
      title={active ? "Watching for new logs" : "Idle"}
    >
      {[0, 108, 216, 756, -1, 324, 648, 540, 432].map((delay, index) => (
        <span
          key={index}
          className={cn(
            "size-1 rounded-[1px] bg-primary",
            delay < 0
              ? "opacity-[0.07]"
              : active
                ? "blyp-lattice-cell"
                : "opacity-30",
          )}
          style={delay >= 0 && active ? { animationDelay: `${delay}ms` } : undefined}
        />
      ))}
    </span>
  );
}

export interface StudioPageProps {
  navigate: (opts: { search: { project?: string } }) => void;
  search: { project?: string; s3?: boolean };
}

export function StudioPage({ navigate, search }: StudioPageProps) {
  const projectPath = search.project ?? "";
  const client = useTRPCClient();
  const [s3Connection, setS3Connection] = useState<S3SetupConnection | null>();
  const [s3DialogOpen, setS3DialogOpen] = useState(false);
  const s3SourceId = s3Connection?.id;
  useEffect(() => {
    if (!search.s3) return;
    let active = true;
    void client.studio.restoreS3Source.mutate()
      .catch(() => null)
      .then((source) => {
        if (!active) return;
        setS3Connection(source);
        setS3DialogOpen(!source);
      });
    return () => { active = false; };
  }, [client, search.s3]);
  const [overviewConnectedAt, setOverviewConnectedAt] = useState(() =>
    new Date().toISOString(),
  );
  const [expandedBackgroundRunId, setExpandedBackgroundRunId] = useState<string | null>(null);
  const [expandedPaymentTraceId, setExpandedPaymentTraceId] = useState<string | null>(null);
  const [pendingDatabaseAiPrompt, setPendingDatabaseAiPrompt] = useState<{
    recordId: string;
    prompt: string;
  } | null>(null);
  const [pendingAgentTaskAiPrompt, setPendingAgentTaskAiPrompt] = useState<{
    taskId: string;
    prompt: string;
  } | null>(null);

  const {
    filters,
    setFilters,
    selection,
    setSelection,
    offset,
    setOffset,
    grouping,
    setGrouping,
    section,
    setSection,
    visitedAtBySection,
    authUi,
    setAuthUi,
    errorUi,
    setErrorUi,
    httpUi,
    setHttpUi,
    draftProjectPath,
    setDraftProjectPath,
  } = useStudioFiltersAndSelection(projectPath);
  const errorSessionState = useErrorSessionState(projectPath);

  const studioData = useStudioData({
    projectPath,
    s3Setup: search.s3,
    sourceId: s3SourceId,
    filters,
    offset,
    grouping,
    section,
    errorUi,
    httpUi,
    authUserId: authUi.selectedUserId,
    selection,
  });

  const {
    entries,
    files,
    metaQuery,
    configQuery,
    filesQuery,
    logsQuery,
    groupQuery,
    recordQuery,
    recordSourceQuery,
    isLoadingMeta,
    isProjectInvalid,
    projectError,
    hasBackendError,
    fallbackModel,
    deferredSearch,
  } = studioData;

  useEffect(() => {
    setSelection(null); setOffset(0); setFilters(current => ({ ...current, fileId: "", from: "", to: "" }));
  }, [studioData.s3Dataset.datasetId, metaQuery.data?.logs.s3?.id]);

  const shouldSyncSelection =
    !isOverviewSection(section) &&
    !isAuthSection(section) &&
    !isAgentsSection(section) &&
    !isDatabaseSection(section) &&
    !isBackgroundSection(section) &&
    !isPaymentsSection(section) &&
    !isHttpSection(section) &&
    !isErrorsSection(section);
  useSyncSelectionFromEntries(entries, selection, setSelection, shouldSyncSelection);
  useSyncErrorSelectionFromEntries(
    studioData.errorsQuery.data?.entries ?? [],
    selection,
    setSelection,
    errorUi.view === "grouped",
    isErrorsSection(section),
  );

  useEffect(() => {
    if (!isHttpSection(section)) {
      return;
    }

    if (studioData.httpQuery.isLoading && !studioData.httpQuery.data) {
      return;
    }

    const requests = studioData.httpQuery.data?.requests ?? [];
    if (requests.length === 0) {
      setSelection(null);
      return;
    }

    const hasMatchingSelection =
      selection?.kind === "record" &&
      requests.some((request) => request.recordId === selection.id);

    if (!hasMatchingSelection) {
      setSelection({ kind: "record", id: requests[0]!.recordId });
    }
  }, [
    section,
    selection,
    setSelection,
    studioData.httpQuery.isLoading,
    studioData.httpQuery.data,
  ]);

  useEffect(() => {
    setOverviewConnectedAt(new Date().toISOString());
  }, [projectPath]);

  useEffect(() => {
    setOffset(0);
    setExpandedBackgroundRunId(null);
    setExpandedPaymentTraceId(null);
    if (section === "overview") {
      setOverviewConnectedAt(new Date().toISOString());
    }
  }, [
    filters.level,
    filters.type,
    deferredSearch,
    filters.fileId,
    filters.from,
    filters.to,
    authUi.selectedUserId,
    projectPath,
    section,
    grouping,
    errorUi.view,
    errorUi.sort,
    errorUi.type,
    errorUi.sourceFile,
    errorUi.sectionTag,
    httpUi.method,
    httpUi.statusGroup,
    httpUi.route,
    httpUi.minDurationMs,
    setOffset,
  ]);

  useEffect(() => {
    if (!studioData.metaQuery.isSuccess) {
      return;
    }

    const validSections = new Set([
      "overview",
      "all-logs",
      "project-config",
      ...(studioData.metaQuery.data?.sections.map((item) => item.id) ?? []),
    ]);
    if (!validSections.has(section)) {
      setSection("overview");
    }
  }, [section, setSection, studioData.metaQuery.isSuccess, studioData.metaQuery.data?.sections]);

  const assistant = useAssistantChat({
    projectPath,
    sourceId: metaQuery.data?.logs.s3?.id,
    datasetId: studioData.s3Dataset.datasetId,
    snapshotVersion: studioData.s3Dataset.status?.version,
    filters,
    deferredSearch,
    selection,
    fallbackModel,
    assistantStatusData: studioData.assistantStatusQuery.data,
  });

  useEffect(() => {
    if (!pendingDatabaseAiPrompt) {
      return;
    }

    if (selection?.kind !== "record" || selection.id !== pendingDatabaseAiPrompt.recordId) {
      return;
    }

    const prompt = pendingDatabaseAiPrompt.prompt;
    setPendingDatabaseAiPrompt(null);

    if (!assistant.activeChatId || assistant.assistantScopeMode === "standalone") {
      assistant.createSelectionChatAndSubmit(prompt);
      return;
    }

    assistant.openAssistant();
    void assistant.submitAssistantPrompt(prompt, "chat", {
      scopeMode: "selection",
    });
  }, [
    assistant.activeChatId,
    assistant.assistantScopeMode,
    assistant.createSelectionChatAndSubmit,
    assistant.openAssistant,
    assistant.submitAssistantPrompt,
    pendingDatabaseAiPrompt,
    selection,
  ]);

  useEffect(() => {
    if (!pendingAgentTaskAiPrompt) {
      return;
    }

    if (selection?.kind !== "agent-task" || selection.id !== pendingAgentTaskAiPrompt.taskId) {
      return;
    }

    const prompt = pendingAgentTaskAiPrompt.prompt;
    setPendingAgentTaskAiPrompt(null);

    if (!assistant.activeChatId || assistant.assistantScopeMode === "standalone") {
      assistant.createSelectionChatAndSubmit(prompt);
      return;
    }

    assistant.openAssistant();
    void assistant.submitAssistantPrompt(prompt, "describe-selection", {
      scopeMode: "selection",
    });
  }, [
    assistant.activeChatId,
    assistant.assistantScopeMode,
    assistant.createSelectionChatAndSubmit,
    assistant.openAssistant,
    assistant.submitAssistantPrompt,
    pendingAgentTaskAiPrompt,
    selection,
  ]);

  const canEdit = Boolean(projectPath && assistant.activeChatId);

  const handleReferenceSelect = (
    reference: Parameters<typeof assistant.handleReferenceSelect>[0],
  ) => {
    setSelection(assistant.handleReferenceSelect(reference));
  };

  const selectedRecord =
    selection?.kind === "record" || selection?.kind === "error-occurrence"
      ? studioData.selectedRecord
      : null;
  const selectedGroup =
    selection?.kind === "group" ? studioData.selectedGroup : null;
  const selectedBackgroundRun =
    selection?.kind === "background-run" ? studioData.selectedBackgroundRun : null;
  const selectedAgentTask =
    selection?.kind === "agent-task" ? studioData.selectedAgentTask : null;
  const selectedPaymentTrace =
    selection?.kind === "payment-trace" ? studioData.selectedPaymentTrace : null;
  const selectedErrorGroup =
    selection?.kind === "error-group" ? studioData.selectedErrorGroup : null;

  const describePrompt =
    "Describe the selected log or structured group like an observability copilot. Explain what happened, likely cause, related signals, and what to inspect next.";
  const currentSectionLabel =
    section === "all-logs"
      ? "All Logs"
      : section === "project-config"
        ? "Project Config"
      : section === "overview"
        ? "Overview"
      : metaQuery.data?.sections.find((item) => item.id === section)?.label ?? "Section";
  const currentSectionCount =
    section === "all-logs"
      ? (logsQuery.data?.totalMatched ?? null)
      : (metaQuery.data?.sections.find((item) => item.id === section)?.count ?? null);

  const handleAskAiToFix = () => {
    if (!selectedErrorGroup) {
      return;
    }

    const representative =
      selectedErrorGroup.occurrences.find(
        (item) => item.id === selectedErrorGroup.group.representativeOccurrenceId,
      ) ?? selectedErrorGroup.occurrences[0];
    if (!representative) {
      return;
    }

    const prompt = [
      "Help me fix this recurring error in my local Studio session.",
      `Fingerprint: ${selectedErrorGroup.group.fingerprint}`,
      `Type: ${selectedErrorGroup.group.errorType}`,
      `Message: ${selectedErrorGroup.group.messageFirstLine}`,
      `Count: ${selectedErrorGroup.group.occurrenceCount}`,
      `First seen: ${selectedErrorGroup.group.firstSeenAt ?? "unknown"}`,
      `Last seen: ${selectedErrorGroup.group.lastSeenAt ?? "unknown"}`,
      representative.fingerprintSource.relativePath
        ? `Source: ${representative.fingerprintSource.relativePath}${representative.fingerprintSource.line ? `:${representative.fingerprintSource.line}` : ""}`
        : null,
      representative.http
        ? `HTTP: ${[representative.http.method, representative.http.path ?? representative.http.url, representative.http.statusCode]
            .filter(Boolean)
            .join(" ")}`
        : null,
      `Structured fields: ${JSON.stringify(representative.structuredFields, null, 2)}`,
      representative.stack ? `Stack trace:\n${representative.stack}` : null,
      representative.messageFirstLine === selectedErrorGroup.group.messageFirstLine &&
      selectedErrorGroup.group.occurrenceCount === 1
        ? "This appears new in the current session."
        : "This is recurring in the current session.",
    ]
      .filter(Boolean)
      .join("\n\n");

    assistant.createSelectionChatAndSubmit(prompt);
  };

  const handleAskAiOnBackgroundRun = () => {
    const detail = studioData.backgroundJobRunQuery.data;
    if (!detail) {
      return;
    }

    setSection("background");
    setSelection({ kind: "background-run", id: detail.run.id });
    assistant.createSelectionChatAndSubmit(
      `Diagnose this failed background job run. Use the full run timeline, identify the failing step, explain the likely root cause, and propose the smallest defensible fix. Job: ${detail.run.jobName}. Status: ${detail.run.status}. Failure: ${detail.run.failure?.message ?? "Unknown failure"}.`,
    );
  };

  const handleAskAiOnAgentTask = () => {
    const detail = studioData.agentTaskQuery.data;
    if (!detail) {
      return;
    }

    setSection("agents");
    setSelection({ kind: "agent-task", id: detail.task.id });
    assistant.createSelectionChatAndSubmit(
      [
        "Diagnose this failed agent task using the full correlated timeline in scope.",
        `Task: ${detail.task.title}`,
        `Status: ${detail.task.status}`,
        detail.failure?.failedStepName ? `Failed step: ${detail.failure.failedStepName}` : null,
        detail.failure?.errorKind ? `Failure kind: ${detail.failure.errorKind}` : null,
        detail.failure?.errorMessage ? `Failure: ${detail.failure.errorMessage}` : null,
        "Separate likely LLM, tool, and agent-logic causes, then propose the smallest defensible fix.",
      ]
        .filter(Boolean)
        .join("\n\n"),
    );
  };

  const handleAskAiOnPaymentTrace = (trace = studioData.paymentTraceQuery.data?.trace) => {
    if (!trace) {
      return;
    }

    setSection("payments");
    setSelection({ kind: "payment-trace", id: trace.id });
    assistant.createSelectionChatAndSubmit(
      [
        "Diagnose this failed checkout/payment trace.",
        `Trace: ${trace.correlationLabel}`,
        `Trace ID: ${trace.id}`,
        `Status: ${trace.status}`,
        trace.userId ? `User ID: ${trace.userId}` : null,
        trace.amount ? `Amount: ${trace.amount.display}` : null,
        trace.durationMs != null ? `Duration: ${formatDurationMs(trace.durationMs)}` : null,
        trace.failureReason ? `Failure reason: ${trace.failureReason}` : null,
        `Webhook events: ${trace.webhookEventCount}`,
        "Use the full selected trace to identify the failing step, missing confirmation signals, likely root cause, and the smallest defensible fix.",
      ]
        .filter(Boolean)
        .join("\n\n"),
    );
  };

  const handleOpenOverviewTarget = (
    target: NonNullable<
      NonNullable<typeof studioData.overviewQuery.data>["liveFeed"][number]["target"]
    > | null,
  ) => {
    if (!target) {
      return;
    }

    setSection(target.sectionId);
    setSelection(target.selection);
  };

  const handleViewOverviewTrace = (
    item: NonNullable<typeof studioData.overviewQuery.data>["recentErrors"][number],
  ) => {
    if (item.traceReference) {
      setGrouping("grouped");
      setSection(item.traceReference.sectionId);
      setSelection(item.traceReference.selection);
      return;
    }

    setSection("errors");
    setSelection({ kind: "error-group", id: item.groupId });
  };

  const handleAskAiForOverviewError = (
    item: NonNullable<typeof studioData.overviewQuery.data>["recentErrors"][number],
  ) => {
    setSection("errors");
    setSelection({ kind: "error-occurrence", id: item.recordId });

    const prompt = [
      "Help me investigate this recent Studio error.",
      `Message: ${item.message}`,
      item.sourceFile
        ? `Source: ${item.sourceFile}${item.sourceLine ? `:${item.sourceLine}` : ""}`
        : null,
      item.timestamp ? `Last seen: ${item.timestamp}` : null,
      "Explain the likely cause, what to inspect next, and suggest a concrete fix if the signal is sufficient.",
    ]
      .filter(Boolean)
      .join("\n\n");

    assistant.createSelectionChatAndSubmit(prompt);
  };

  const handleViewHttpTrace = (traceGroupId: string) => {
    setGrouping("grouped");
    setSection("all-logs");
    setSelection({ kind: "group", id: traceGroupId });
  };

  return (
    <>
      <SidebarProvider>
        <AppSidebar
          project={
            <ProjectSwitcher
              absolutePath={metaQuery.data?.project.absolutePath}
              draftProjectPath={draftProjectPath}
              invalid={isProjectInvalid}
              onDraftProjectPathChange={setDraftProjectPath}
              onInspect={() =>
                navigate({ search: { project: draftProjectPath || undefined } })
              }
            />
          }
          footer={
            filesQuery.isError ? (
              <ErrorState
                title="Log discovery failed"
                description={filesQuery.error.message}
                size="compact"
              />
            ) : (
              <LogFilesPanel
                files={files}
                activeFileId={filters.fileId}
                mode={metaQuery.data?.logs.mode ?? "file"}
                onSelectFile={(fileId) =>
                  setFilters((current: typeof filters) => ({ ...current, fileId }))
                }
              />
            )
          }
        >
          <StudioSectionNavigation
            projectPath={projectPath}
            meta={metaQuery.data}
            section={section}
            visitedAtBySection={visitedAtBySection}
            onSelect={setSection}
          />
        </AppSidebar>
        <SidebarInset className="min-w-0">
          <header className="sticky top-0 z-20 flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-border bg-background/85 px-3 py-2 backdrop-blur-md supports-[backdrop-filter]:bg-background/70 sm:h-12 sm:flex-nowrap sm:py-0 md:px-4">
            <div className="flex min-w-0 flex-1 items-center gap-2 sm:flex-initial">
              <SidebarTrigger className="-ml-1 text-muted-foreground hover:text-foreground" />
              <Separator
                orientation="vertical"
                className="mr-1 data-[orientation=vertical]:h-4"
              />
              <StreamingIndicator active={!hasBackendError && !isProjectInvalid && !isLoadingMeta && (metaQuery.data?.logs.mode !== "s3" || (studioData.s3Dataset.status?.state === "ready" && !!studioData.s3Dataset.status.follow))} />
              <h1 className="truncate font-heading text-[0.95rem] font-semibold tracking-[-0.02em]">
                {currentSectionLabel}
              </h1>
              {currentSectionCount !== null ? (
                <span className="hidden font-mono text-[0.72rem] tabular-nums text-muted-foreground sm:inline">
                  {currentSectionCount.toLocaleString()}
                </span>
              ) : null}
            </div>
            <StudioToolbar
              facets={studioData.facetsQuery.data}
              filters={filters}
              grouping={grouping}
              meta={metaQuery.data}
              section={section}
              files={files}
              onStartStandaloneChat={assistant.createStandaloneChat}
              onFilterChange={setFilters}
              onGroupingChange={setGrouping}
              onResetFilters={() => setFilters(DEFAULT_FILTERS)}
            />
            <ThemeToggle />
          </header>
          <div className="min-h-full p-4 text-foreground xl:p-6">
            {search.s3 ? (
              <S3SetupDialog
                key={s3SourceId}
                open={s3DialogOpen}
                source={s3Connection ?? undefined}
                onOpenChange={setS3DialogOpen}
                onConfigured={(source) => {
                  setS3Connection(source);
                  setS3DialogOpen(false);
                }}
              />
            ) : null}
            {metaQuery.data?.logs.s3 ? (
              <S3SourcePanel
                source={metaQuery.data.logs.s3}
                dataset={studioData.s3Dataset}
                onConfigure={search.s3 ? () => setS3DialogOpen(true) : undefined}
              />
            ) : null}
            <div key={section} className="blyp-fade-up mx-auto grid max-w-[1720px] gap-5">
              <div
                className={
                  isOverviewSection(section)
                    ? "grid gap-5 lg:grid-cols-[minmax(0,1fr)]"
                    : "grid gap-5 lg:grid-cols-[minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_minmax(21rem,25rem)]"
                }
              >
                <div className="min-w-0">
                  {
          hasBackendError ? (
            <ErrorState
              title="Studio backend failed"
              action={search.s3 && !metaQuery.data?.logs.s3 ? (
                <Button variant="outline" size="sm" onClick={() => setS3DialogOpen(true)}>
                  Configure S3
                </Button>
              ) : undefined}
              description={
                metaQuery.error?.message ??
                configQuery.error?.message ??
                filesQuery.error?.message ??
                logsQuery.error?.message ??
                studioData.errorsQuery.error?.message ??
                studioData.overviewQuery.error?.message ??
                studioData.authQuery.error?.message ??
                studioData.agentsQuery.error?.message ??
                studioData.agentTaskQuery.error?.message ??
                studioData.backgroundJobsQuery.error?.message ??
                studioData.httpQuery.error?.message ??
                studioData.backgroundJobRunQuery.error?.message ??
                studioData.paymentsQuery.error?.message ??
                studioData.paymentTraceQuery.error?.message ??
                studioData.databaseQuery.error?.message ??
                groupQuery.error?.message ??
                studioData.errorGroupQuery.error?.message ??
                recordQuery.error?.message ??
                "Unknown Studio error"
              }
            />
          ) : search.s3 && s3Connection === undefined ? (
            <PanelSkeleton rows={6} />
          ) : search.s3 && !s3SourceId ? (
            <div className="grid justify-items-center gap-3 py-12 text-center">
              <p className="text-sm text-muted-foreground">Choose an S3 bucket to browse Blyp logs.</p>
              <Button variant="outline" onClick={() => setS3DialogOpen(true)}>Configure S3</Button>
            </div>
          ) : isProjectInvalid ? (
            <ErrorState
              title="Target project is invalid"
              description={projectError}
            />
          ) : isLoadingMeta ? (
            <PanelSkeleton rows={8} />
          ) : isProjectConfigSection(section) ? (
            metaQuery.data ? (
              <ProjectConfigPanel
                meta={metaQuery.data}
                config={configQuery.data}
              />
            ) : (
              <PanelSkeleton rows={6} />
            )
          ) : metaQuery.data?.logs.mode === "s3" && !studioData.s3Dataset.datasetId ? (
            <p className="py-12 text-center text-sm text-muted-foreground">Choose a time range and load logs to inspect this source.</p>
          ) : isOverviewSection(section) ? (
            <OverviewView
              live={metaQuery.data?.logs.mode !== "s3" || (studioData.s3Dataset.status?.state === "ready" && !!studioData.s3Dataset.status.follow)}
              overview={studioData.overviewQuery.data}
              connectedAt={overviewConnectedAt}
              onSelect={setSection}
              onSelectFeedTarget={handleOpenOverviewTarget}
              onViewTrace={handleViewOverviewTrace}
              onAskAiForError={handleAskAiForOverviewError}
            />
          ) : isErrorsSection(section) ? (
            <ErrorsView
              data={studioData.errorsQuery.data}
              loading={studioData.errorsQuery.isLoading}
              selection={selection}
              ui={errorUi}
              resolvedAtByFingerprint={errorSessionState.state.resolvedAtByFingerprint}
              ignoredByFingerprint={errorSessionState.state.ignoredByFingerprint}
              resolvedCollapsed={errorSessionState.state.resolvedCollapsed}
              onUiChange={setErrorUi}
              onSelect={setSelection}
              onToggleResolvedCollapsed={errorSessionState.setResolvedCollapsed}
              onUnignore={errorSessionState.unignore}
            />
          ) : section === "auth" ? (
            <AuthView
              auth={studioData.authQuery.data}
              loading={studioData.authQuery.isLoading}
              offset={offset}
              limit={100}
              selectedRecordId={selection?.kind === "record" ? selection.id : null}
              selectedUserId={authUi.selectedUserId}
              selectedPatternId={authUi.selectedPatternId}
              onPageChange={setOffset}
              onSelectRecord={(recordId) => setSelection({ kind: "record", id: recordId })}
              onSelectUser={(userId) => {
                setAuthUi((current) => ({
                  ...current,
                  selectedUserId: userId,
                }));
                setOffset(0);
              }}
              onResetUser={() => {
                setAuthUi((current) => ({
                  ...current,
                  selectedUserId: null,
                }));
                setOffset(0);
              }}
              onSelectPattern={(pattern) => {
                setAuthUi((current) => ({
                  ...current,
                  selectedPatternId: pattern.id,
                }));
                const firstRecordId = pattern.recordIds[0];
                if (firstRecordId) {
                  setSelection({ kind: "record", id: firstRecordId });
                }
              }}
            />
          ) : section === "database" ? (
            <DatabaseView
              database={studioData.databaseQuery.data}
              loading={studioData.databaseQuery.isLoading}
              selectedRecordId={selection?.kind === "record" ? selection.id : null}
              onSelectRecord={(recordId) => setSelection({ kind: "record", id: recordId })}
              onAskAi={(query) => {
                const prompt = buildSlowQueryPrompt(query);
                setPendingDatabaseAiPrompt({
                  recordId: query.recordId,
                  prompt,
                });
                setSelection({ kind: "record", id: query.recordId });
              }}
            />
          ) : isAgentsSection(section) ? (
            <AgentsView
              agents={studioData.agentsQuery.data}
              loading={studioData.agentsQuery.isLoading}
              selectedTaskId={selection?.kind === "agent-task" ? selection.id : null}
              onSelectTask={(taskId) => setSelection({ kind: "agent-task", id: taskId })}
              onAskAi={(taskId) => {
                setSection("agents");
                setPendingAgentTaskAiPrompt({
                  taskId,
                  prompt:
                    "Diagnose this failed agent task using the full correlated timeline in scope. Identify the failing step, separate likely LLM, tool, and agent-logic causes, and propose the smallest defensible fix.",
                });
                setSelection({ kind: "agent-task", id: taskId });
              }}
            />
          ) : isHttpSection(section) ? (
            <HttpView
              page={studioData.httpQuery.data}
              loading={studioData.httpQuery.isLoading}
              selectedRecordId={selection?.kind === "record" ? selection.id : null}
              httpUi={httpUi}
              onHttpUiChange={setHttpUi}
              onResetHttpFilters={() => setHttpUi(DEFAULT_HTTP_UI)}
              onSelectRecord={(recordId) => setSelection({ kind: "record", id: recordId })}
              onPageChange={setOffset}
              onSelectRoute={(route) => {
                setOffset(0);
                setHttpUi((current) => ({ ...current, route }));
              }}
              onViewTrace={handleViewHttpTrace}
            />
          ) : isPaymentsSection(section) ? (
            <PaymentsView
              page={studioData.paymentsQuery.data}
              loading={studioData.paymentsQuery.isLoading}
              selectedTraceId={selection?.kind === "payment-trace" ? selection.id : null}
              expandedTraceId={expandedPaymentTraceId}
              expandedTraceDetail={
                expandedPaymentTraceId &&
                selection?.kind === "payment-trace" &&
                expandedPaymentTraceId === selection.id
                  ? studioData.paymentTraceQuery.data
                  : null
              }
              expandedTraceLoading={
                Boolean(expandedPaymentTraceId) &&
                selection?.kind === "payment-trace" &&
                expandedPaymentTraceId === selection.id &&
                studioData.paymentTraceQuery.isLoading
              }
              onSelectTrace={(traceId) => {
                setExpandedPaymentTraceId(null);
                setSelection({ kind: "payment-trace", id: traceId });
              }}
              onToggleExpand={(traceId) => {
                const nextExpandedTraceId =
                  expandedPaymentTraceId === traceId ? null : traceId;
                setExpandedPaymentTraceId(nextExpandedTraceId);
                if (nextExpandedTraceId) {
                  setSelection({ kind: "payment-trace", id: nextExpandedTraceId });
                }
              }}
              onAskAi={handleAskAiOnPaymentTrace}
            />
          ) : isBackgroundSection(section) ? (
            <BackgroundJobsView
              page={studioData.backgroundJobsQuery.data}
              loading={studioData.backgroundJobsQuery.isLoading}
              selectedRunId={selection?.kind === "background-run" ? selection.id : null}
              expandedRunId={expandedBackgroundRunId}
              expandedRunDetail={
                expandedBackgroundRunId &&
                selection?.kind === "background-run" &&
                expandedBackgroundRunId === selection.id
                  ? studioData.backgroundJobRunQuery.data
                  : null
              }
              expandedRunLoading={
                Boolean(expandedBackgroundRunId) &&
                selection?.kind === "background-run" &&
                expandedBackgroundRunId === selection.id &&
                studioData.backgroundJobRunQuery.isLoading
              }
              onSelectRun={(runId) => {
                setExpandedBackgroundRunId(null);
                setSelection({ kind: "background-run", id: runId });
              }}
              onToggleExpand={(runId) => {
                const nextExpandedRunId =
                  expandedBackgroundRunId === runId ? null : runId;
                setExpandedBackgroundRunId(nextExpandedRunId);
                if (nextExpandedRunId) {
                  setSelection({ kind: "background-run", id: nextExpandedRunId });
                }
              }}
            />
          ) : (
            <LogList
              entries={entries}
              selection={selection}
              offset={logsQuery.data?.offset ?? offset}
              limit={logsQuery.data?.limit ?? 100}
              totalEntries={logsQuery.data?.totalEntries ?? 0}
              totalMatched={logsQuery.data?.totalMatched ?? 0}
              truncated={logsQuery.data?.truncated ?? false}
              loading={logsQuery.isLoading}
              title={currentSectionLabel}
              emptyTitle="No records matched this section"
              emptyDescription="This section hides when there is no signal. Try a different file, date range, or search term."
              onSelect={setSelection}
              onPageChange={setOffset}
            />
          )}
                  </div>
                {!isOverviewSection(section) ? (
                  <div className="min-w-0 xl:sticky xl:top-4 xl:self-start">
                    {selection?.kind === "group" ? (
                      <GroupDetailPanel
                        group={selectedGroup}
                        loading={groupQuery.isLoading}
                        onDescribeWithAi={() => {
                          assistant.handleDescribeSelection(
                            "Describe the selected structured group like an observability copilot. Explain what happened, likely cause, related signals, and what to inspect next.",
                          );
                        }}
                        onSelectRecord={(recordId) => {
                          setSelection({ kind: "record", id: recordId });
                        }}
                      />
                    ) : selection?.kind === "error-group" ? (
                      <ErrorDetailPanel
                        group={selectedErrorGroup}
                        occurrence={null}
                        record={null}
                        loading={studioData.errorGroupQuery.isLoading}
                        resolvedAt={
                          errorSessionState.state.resolvedAtByFingerprint[selection.id] ?? null
                        }
                        ignored={Boolean(errorSessionState.state.ignoredByFingerprint[selection.id])}
                        onAskAi={handleAskAiToFix}
                        onMarkResolved={() => errorSessionState.markResolved(selection.id)}
                        onIgnore={() => errorSessionState.ignore(selection.id)}
                        onViewTrace={() => {
                          const traceGroupId = selectedErrorGroup?.group.relatedTraceGroupId;
                          if (!traceGroupId) {
                            return;
                          }
                          setGrouping("grouped");
                          setSection("all-logs");
                          setSelection({ kind: "group", id: traceGroupId });
                        }}
                      />
                    ) : selection?.kind === "agent-task" ? (
                      <AgentTaskDetailPanel
                        detail={selectedAgentTask}
                        loading={studioData.agentTaskQuery.isLoading}
                        onAskAi={handleAskAiOnAgentTask}
                      />
                    ) : selection?.kind === "background-run" ? (
                      <BackgroundJobDetailPanel
                        detail={selectedBackgroundRun}
                        loading={studioData.backgroundJobRunQuery.isLoading}
                        onAskAi={handleAskAiOnBackgroundRun}
                      />
                    ) : selection?.kind === "payment-trace" ? (
                      <div className="space-y-4">
                        <EmptyState
                          title={selectedPaymentTrace?.trace.correlationLabel ?? "Select a payment trace"}
                          description={
                            selectedPaymentTrace
                              ? `Status ${selectedPaymentTrace.trace.status}. Expand the trace in the Payments view to inspect the full timeline or ask AI for diagnosis.`
                              : "Choose a payment trace to inspect its lifecycle."
                          }
                          size="compact"
                          action={
                            selectedPaymentTrace &&
                            (selectedPaymentTrace.trace.status === "DECLINED" ||
                              selectedPaymentTrace.trace.status === "ERROR") ? (
                              <button
                                type="button"
                                className="text-xs font-medium text-primary"
                                onClick={() => handleAskAiOnPaymentTrace(selectedPaymentTrace.trace)}
                              >
                                Ask AI
                              </button>
                            ) : undefined
                          }
                        />
                      </div>
                    ) : selection?.kind === "error-occurrence" ? (
                      <ErrorDetailPanel
                        group={null}
                        occurrence={
                          studioData.errorsQuery.data?.occurrences.find(
                            (item) => item.id === selection.id,
                          ) ?? null
                        }
                        record={selectedRecord}
                        recordSource={recordSourceQuery.data ?? null}
                        recordSourceLoading={recordSourceQuery.isLoading}
                      />
                    ) : (
                      <LogDetailPanel
                        record={selectedRecord}
                        source={recordSourceQuery.data ?? null}
                        sourceLoading={recordSourceQuery.isLoading}
                        onDescribeWithAi={() => {
                          assistant.handleDescribeSelection(
                            "Describe the selected log like an observability copilot. Explain what happened, likely cause, related signals, and what to inspect next.",
                          );
                        }}
                      />
                    )}
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </SidebarInset>
      </SidebarProvider>
      {!hasBackendError && !isProjectInvalid && !isLoadingMeta && (
        <AssistantSheet
          open={assistant.assistantOpen}
          activeChatId={assistant.activeChatId}
          canDescribeSelection={selection !== null}
          canEdit={canEdit}
          chatError={assistant.assistantError}
          chatSessions={assistant.chatSessions}
          draft={assistant.assistantDraft}
          messages={assistant.messages}
          model={assistant.selectedModel}
          scopeLabel={assistant.scopeLabel}
          statusState={assistant.assistantStatus}
          status={studioData.assistantStatusQuery.data}
          onCreateChat={assistant.createStandaloneChat}
          onDraftChange={(value) => {
            if (canEdit) {
              assistant.updateChatDraft(projectPath, assistant.activeChatId!, value);
            }
          }}
          onModelChange={(value) => {
            if (canEdit) {
              assistant.updateChatModel(projectPath, assistant.activeChatId!, value);
            }
          }}
          onDescribeSelection={() => {
            if (selection?.kind === "error-group") {
              handleAskAiToFix();
              return;
            }
            assistant.handleDescribeSelection(describePrompt);
          }}
          onOpenChange={(next) => (next ? assistant.openAssistant() : assistant.closeAssistant())}
          onQuickAction={(prompt) => {
            void assistant.submitAssistantPrompt(prompt, "chat", {
              scopeMode: assistant.assistantScopeMode,
            });
          }}
          onReferenceSelect={handleReferenceSelect}
          onSelectChat={assistant.switchAssistantChat}
          onSend={() => {
            void assistant.submitAssistantPrompt(assistant.assistantDraft, "chat", {
              scopeMode: assistant.assistantScopeMode,
            });
          }}
          onStop={assistant.stopAssistant}
        />
      )}
    </>
  );
}

function buildSlowQueryPrompt(
  query: {
    operation: string;
    modelOrTable: string | null;
    durationMs: number | null;
    requestId: string | null;
    traceId: string | null;
    queryText: string | null;
    params?: unknown;
  },
): string {
  const context = [
    `Slow database query detected above the 100ms threshold.`,
    `Operation: ${query.operation}`,
    `Model or table: ${query.modelOrTable ?? "Unknown"}`,
    `Duration: ${formatDurationMs(query.durationMs)}`,
    query.requestId ? `Request ID: ${query.requestId}` : null,
    query.traceId ? `Trace ID: ${query.traceId}` : null,
    query.queryText ? `Query: ${query.queryText}` : null,
    query.params !== undefined && query.params !== null
      ? `Redacted params: ${safeStringify(query.params)}`
      : null,
  ]
    .filter(Boolean)
    .join("\n");

  return `${context}\n\nSuggest likely causes, indexing or query-shape improvements, and what to inspect next. Keep recommendations grounded in the query details above.`;
}

function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}
