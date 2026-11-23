import {
  cancelS3Dataset,
  closeS3Dataset,
  extendS3Dataset,
  openS3Dataset,
  parseS3Uri,
  refreshS3Dataset,
  registerS3Source,
  s3DatasetStatus,
} from "../studio/s3";
import { TRPCError } from "@trpc/server";
import { z } from "zod";

import { publicProcedure, router } from "../index";
import { StudioAssistantDisabledError } from "../studio/assistant-provider";
import { s3ConnectionInput, s3SessionCookie } from "../studio/s3-session-cookie";
import {
  describeStudioSelection,
  generateStudioChatTitle,
  getStudioAssistantStatus,
  getStudioAgentTask,
  getStudioAgents,
  addStudioCustomSection,
  getStudioAuth,
  getStudioBackgroundJobRun,
  getStudioBackgroundJobs,
  getStudioConfig,
  getStudioDatabase,
  getStudioErrorGroup,
  getStudioErrors,
  getStudioFacets,
  getStudioFiles,
  getStudioGroup,
  getStudioHttp,
  getStudioLogs,
  getStudioMeta,
  getStudioOverview,
  getStudioPaymentTrace,
  getStudioPayments,
  getStudioRecord,
  getStudioRecordSource,
  replyWithStudioAssistant,
} from "../studio/service";

const studioLogsInput = z.object({
  sourceId: z.string().optional(), datasetId: z.string().optional(), snapshotVersion: z.number().int().min(0).optional(), projectPath: z.string().optional(),
  limit: z.number().int().positive().max(500).optional(),
  offset: z.number().int().min(0).optional(),
  level: z.string().optional(),
  type: z.string().optional(),
  search: z.string().optional(),
  fileId: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  grouping: z.enum(["flat", "grouped"]).optional(),
  sectionId: z.string().optional(),
});

const studioErrorsInput = z.object({
  sourceId: z.string().optional(), datasetId: z.string().optional(), snapshotVersion: z.number().int().min(0).optional(), projectPath: z.string().optional(),
  limit: z.number().int().positive().max(500).optional(),
  offset: z.number().int().min(0).optional(),
  view: z.enum(["grouped", "raw"]).optional(),
  sort: z.enum(["most-recent", "most-frequent", "first-seen"]).optional(),
  type: z.string().optional(),
  sourceFile: z.string().optional(),
  search: z.string().optional(),
  fileId: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  sectionId: z.string().optional(),
});

const studioAuthInput = z.object({
  sourceId: z.string().optional(), datasetId: z.string().optional(), snapshotVersion: z.number().int().min(0).optional(), projectPath: z.string().optional(),
  fileId: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  search: z.string().optional(),
  offset: z.number().int().min(0).optional(),
  limit: z.number().int().positive().max(500).optional(),
  userId: z.string().optional(),
  sectionId: z.string().optional(),
});

const studioDatabaseInput = z.object({
  sourceId: z.string().optional(), datasetId: z.string().optional(), snapshotVersion: z.number().int().min(0).optional(), projectPath: z.string().optional(),
  fileId: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  search: z.string().optional(),
  offset: z.number().int().min(0).optional(),
  limit: z.number().int().positive().max(500).optional(),
});

const studioAgentsInput = z.object({
  sourceId: z.string().optional(), datasetId: z.string().optional(), snapshotVersion: z.number().int().min(0).optional(), projectPath: z.string().optional(),
  fileId: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  search: z.string().optional(),
  offset: z.number().int().min(0).optional(),
  limit: z.number().int().positive().max(500).optional(),
});

const studioBackgroundJobsInput = z.object({
  sourceId: z.string().optional(), datasetId: z.string().optional(), snapshotVersion: z.number().int().min(0).optional(), projectPath: z.string().optional(),
  fileId: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  search: z.string().optional(),
  offset: z.number().int().min(0).optional(),
  limit: z.number().int().positive().max(500).optional(),
});

const studioPaymentsInput = z.object({
  sourceId: z.string().optional(), datasetId: z.string().optional(), snapshotVersion: z.number().int().min(0).optional(), projectPath: z.string().optional(),
  fileId: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  search: z.string().optional(),
  offset: z.number().int().min(0).optional(),
  limit: z.number().int().positive().max(500).optional(),
});

const studioHttpInput = z.object({
  sourceId: z.string().optional(), datasetId: z.string().optional(), snapshotVersion: z.number().int().min(0).optional(), projectPath: z.string().optional(),
  fileId: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  search: z.string().optional(),
  offset: z.number().int().min(0).optional(),
  limit: z.number().int().positive().max(500).optional(),
  method: z.string().optional(),
  statusGroup: z.enum(["2xx", "3xx", "4xx", "5xx"]).optional(),
  route: z.string().optional(),
  minDurationMs: z.number().nonnegative().optional(),
});

const studioOverviewInput = z.object({
  sourceId: z.string().optional(), datasetId: z.string().optional(), snapshotVersion: z.number().int().min(0).optional(), projectPath: z.string().optional(),
  fileId: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  search: z.string().optional(),
});

const assistantInput = z.object({
  sourceId: z.string().optional(), datasetId: z.string().optional(), snapshotVersion: z.number().int().min(0).optional(), projectPath: z.string().optional(),
  history: z.array(
    z.object({
      role: z.enum(["user", "assistant"]),
      content: z.string(),
    }),
  ),
  filters: z.object({
    level: z.string().optional(),
    type: z.string().optional(),
    search: z.string().optional(),
    fileId: z.string().optional(),
    from: z.string().optional(),
    to: z.string().optional(),
  }),
  selectedRecordId: z.string().optional(),
  selectedGroupId: z.string().optional(),
  selectedBackgroundRunId: z.string().optional(),
  selectedAgentTaskId: z.string().optional(),
  selectedPaymentTraceId: z.string().optional(),
});

const localStudioProcedure = publicProcedure.use(({ ctx, next }) => {
  if (!ctx.localStudioRequest) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Open Studio on localhost to configure an S3 bucket.",
    });
  }
  ctx.localStudioRequest.resHeaders.set("cache-control", "no-store");
  return next({ ctx: { localStudioRequest: ctx.localStudioRequest } });
});

export const studioRouter = router({
  configureS3Source: localStudioProcedure
    .input(s3ConnectionInput.extend({ storeInCookie: z.boolean().default(false) }))
    .mutation(({ ctx, input: { storeInCookie, ...settings } }) => {
      const { url, req, resHeaders } = ctx.localStudioRequest;
      const cookie = s3SessionCookie(url);
      try {
        const { uri, ...connection } = settings;
        const saved = storeInCookie ? cookie.seal(settings) : cookie.read(req) ? cookie.clear : null;
        const source = registerS3Source({ ...parseS3Uri(uri), ...connection });
        if (saved) resHeaders.append("set-cookie", saved);
        return { ...source, forcePathStyle: connection.forcePathStyle ?? false, storeInCookie };
      } catch (error) {
        const message = error instanceof URIError
          ? "Invalid S3 URL encoding."
          : error instanceof Error
            ? error.message
            : "Invalid S3 connection settings.";
        throw new TRPCError({
          code: "BAD_REQUEST",
          message,
        });
      }
    }),
  restoreS3Source: localStudioProcedure.mutation(({ ctx }) => {
    const { url, req, resHeaders } = ctx.localStudioRequest;
    const cookie = s3SessionCookie(url);
    const saved = cookie.read(req);
    if (!saved) return null;
    const settings = cookie.open(saved);
    if (!settings) {
      resHeaders.append("set-cookie", cookie.clear);
      return null;
    }
    const { uri, ...connection } = settings;
    const source = registerS3Source({ ...parseS3Uri(uri), ...connection });
    return { ...source, forcePathStyle: connection.forcePathStyle ?? false, storeInCookie: true };
  }),
  openS3Dataset: publicProcedure.input(z.object({sourceId:z.string(),from:z.string(),to:z.string(),follow:z.boolean().optional()})).mutation(({input})=>openS3Dataset(input)),
  extendS3Dataset: publicProcedure.input(z.object({datasetId:z.string()})).mutation(({input})=>extendS3Dataset(input.datasetId)),
  refreshS3Dataset: publicProcedure.input(z.object({datasetId:z.string()})).mutation(({input})=>refreshS3Dataset(input.datasetId)),
  closeS3Dataset: publicProcedure.input(z.object({datasetId:z.string()})).mutation(({input})=>closeS3Dataset(input.datasetId)),
  cancelS3Dataset: publicProcedure.input(z.object({datasetId:z.string()})).mutation(({input})=>cancelS3Dataset(input.datasetId)),
  s3DatasetStatus: publicProcedure.input(z.object({datasetId:z.string()})).query(({input})=>s3DatasetStatus(input.datasetId)),
  meta: publicProcedure
    .input(z.object({ sourceId: z.string().optional(), datasetId: z.string().optional(), snapshotVersion: z.number().int().min(0).optional(), projectPath: z.string().optional() }).optional())
    .query(({ input }) => getStudioMeta(input?.projectPath, input)),
  config: publicProcedure
    .input(z.object({ sourceId: z.string().optional(), datasetId: z.string().optional(), snapshotVersion: z.number().int().min(0).optional(), projectPath: z.string().optional() }).optional())
    .query(({ input }) => getStudioConfig(input?.projectPath, input)),
  files: publicProcedure
    .input(z.object({ sourceId: z.string().optional(), datasetId: z.string().optional(), snapshotVersion: z.number().int().min(0).optional(), projectPath: z.string().optional() }).optional())
    .query(({ input }) => getStudioFiles(input?.projectPath, input)),
  logs: publicProcedure
    .input(studioLogsInput.optional())
    .query(({ input }) => getStudioLogs(input ?? {})),
  errors: publicProcedure
    .input(studioErrorsInput.optional())
    .query(({ input }) => getStudioErrors(input ?? {})),
  overview: publicProcedure
    .input(studioOverviewInput.optional())
    .query(({ input }) => getStudioOverview(input ?? {})),
  auth: publicProcedure
    .input(studioAuthInput.optional())
    .query(({ input }) => getStudioAuth(input ?? {})),
  backgroundJobs: publicProcedure
    .input(studioBackgroundJobsInput.optional())
    .query(({ input }) => getStudioBackgroundJobs(input ?? {})),
  payments: publicProcedure
    .input(studioPaymentsInput.optional())
    .query(({ input }) => getStudioPayments(input ?? {})),
  paymentTrace: publicProcedure
    .input(
      z.object({
        sourceId: z.string().optional(), datasetId: z.string().optional(), snapshotVersion: z.number().int().min(0).optional(), projectPath: z.string().optional(),
        traceId: z.string(),
        fileId: z.string().optional(),
        from: z.string().optional(),
        to: z.string().optional(),
        search: z.string().optional(),
      }),
    )
    .query(({ input }) => getStudioPaymentTrace(input)),
  http: publicProcedure
    .input(studioHttpInput.optional())
    .query(({ input }) => getStudioHttp(input ?? {})),
  backgroundJobRun: publicProcedure
    .input(
      z.object({
        sourceId: z.string().optional(), datasetId: z.string().optional(), snapshotVersion: z.number().int().min(0).optional(), projectPath: z.string().optional(),
        runId: z.string(),
        fileId: z.string().optional(),
        from: z.string().optional(),
        to: z.string().optional(),
        search: z.string().optional(),
      }),
    )
    .query(({ input }) => getStudioBackgroundJobRun(input)),
  database: publicProcedure
    .input(studioDatabaseInput.optional())
    .query(({ input }) => getStudioDatabase(input ?? {})),
  agents: publicProcedure
    .input(studioAgentsInput.optional())
    .query(({ input }) => getStudioAgents(input ?? {})),
  agentTask: publicProcedure
    .input(
      z.object({
        sourceId: z.string().optional(), datasetId: z.string().optional(), snapshotVersion: z.number().int().min(0).optional(), projectPath: z.string().optional(),
        taskId: z.string(),
        fileId: z.string().optional(),
        from: z.string().optional(),
        to: z.string().optional(),
        search: z.string().optional(),
      }),
    )
    .query(({ input }) => getStudioAgentTask(input)),
  fileLogs: publicProcedure
    .input(
      z.object({
        sourceId: z.string().optional(), datasetId: z.string().optional(), snapshotVersion: z.number().int().min(0).optional(), projectPath: z.string().optional(),
        fileId: z.string(),
        limit: z.number().int().positive().max(500).optional(),
        offset: z.number().int().min(0).optional(),
        level: z.string().optional(),
        type: z.string().optional(),
        search: z.string().optional(),
        from: z.string().optional(),
        to: z.string().optional(),
        grouping: z.enum(["flat", "grouped"]).optional(),
      }),
    )
    .query(({ input }) => getStudioLogs(input)),
  facets: publicProcedure
    .input(
      z
        .object({
          sourceId: z.string().optional(), datasetId: z.string().optional(), snapshotVersion: z.number().int().min(0).optional(), projectPath: z.string().optional(),
          level: z.string().optional(),
          search: z.string().optional(),
          fileId: z.string().optional(),
          from: z.string().optional(),
          to: z.string().optional(),
          sectionId: z.string().optional(),
        })
        .optional(),
    )
    .query(({ input }) => getStudioFacets(input ?? {})),
  addCustomSection: publicProcedure
    .input(
      z.object({
        sourceId: z.string().optional(), datasetId: z.string().optional(), snapshotVersion: z.number().int().min(0).optional(), projectPath: z.string().optional(),
        name: z.string().min(1),
        icon: z.string().min(1),
        match: z.object({
          fields: z.array(z.string()).optional(),
          routes: z.array(z.string()).optional(),
          messages: z.array(z.string()).optional(),
        }),
      }),
    )
    .mutation(({ input }) => addStudioCustomSection(input)),
  group: publicProcedure
    .input(
      z.object({
        sourceId: z.string().optional(), datasetId: z.string().optional(), snapshotVersion: z.number().int().min(0).optional(), projectPath: z.string().optional(),
        groupId: z.string(),
      }),
    )
    .query(({ input }) => getStudioGroup(input)),
  errorGroup: publicProcedure
    .input(
      z.object({
        sourceId: z.string().optional(), datasetId: z.string().optional(), snapshotVersion: z.number().int().min(0).optional(), projectPath: z.string().optional(),
        fingerprint: z.string(),
      }),
    )
    .query(({ input }) => getStudioErrorGroup(input)),
  record: publicProcedure
    .input(
      z.object({
        sourceId: z.string().optional(), datasetId: z.string().optional(), snapshotVersion: z.number().int().min(0).optional(), projectPath: z.string().optional(),
        recordId: z.string(),
      }),
    )
    .query(({ input }) => getStudioRecord(input)),
  recordSource: publicProcedure
    .input(
      z.object({
        sourceId: z.string().optional(), datasetId: z.string().optional(), snapshotVersion: z.number().int().min(0).optional(), projectPath: z.string().optional(),
        recordId: z.string(),
      }),
    )
    .query(({ input }) => getStudioRecordSource(input)),
  assistantStatus: publicProcedure
    .input(z.object({ sourceId: z.string().optional(), datasetId: z.string().optional(), snapshotVersion: z.number().int().min(0).optional(), projectPath: z.string().optional() }).optional())
    .query(({ input }) => getStudioAssistantStatus(input?.projectPath)),
  generateChatTitle: publicProcedure
    .input(
      z.object({
        sourceId: z.string().optional(), datasetId: z.string().optional(), snapshotVersion: z.number().int().min(0).optional(), projectPath: z.string().optional(),
        prompt: z.string().min(1),
      }),
    )
    .mutation(async ({ input }) => {
      try {
        return await generateStudioChatTitle(input);
      } catch (error) {
        throw toAssistantTrpcError(error);
      }
    }),
  assistantReply: publicProcedure
    .input(assistantInput)
    .mutation(async ({ input }) => {
      try {
        return await replyWithStudioAssistant(input);
      } catch (error) {
        throw toAssistantTrpcError(error);
      }
    }),
  describeSelection: publicProcedure
    .input(assistantInput)
    .mutation(async ({ input }) => {
      try {
        return await describeStudioSelection(input);
      } catch (error) {
        throw toAssistantTrpcError(error);
      }
    }),
});

function toAssistantTrpcError(error: unknown): TRPCError {
  if (error instanceof StudioAssistantDisabledError) {
    return new TRPCError({
      code: "PRECONDITION_FAILED",
      message: error.message,
      cause: error,
    });
  }

  if (error instanceof Error && error.message.startsWith("AI is not configured:")) {
    return new TRPCError({
      code: "PRECONDITION_FAILED",
      message: error.message,
      cause: error,
    });
  }

  return new TRPCError({
    code: "INTERNAL_SERVER_ERROR",
    message: error instanceof Error ? error.message : "Studio assistant failed.",
    cause: error,
  });
}
