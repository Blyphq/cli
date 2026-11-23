import { useId, useState } from "react";
import { CalendarDays, Cloud, RefreshCw, Settings2 } from "lucide-react";
import { S3_MAX_RANGE_DAYS, S3_MAX_RANGE_MS } from "@blyp-cli/api/studio/s3-format";
import type { DateRange } from "react-day-picker";
import { Button, buttonVariants } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatBytes, formatCalendarDate, type StudioMeta } from "@/lib/studio";
import type { useS3Dataset } from "@/hooks/use-s3-dataset";

const timeRanges = [
  { value: "15", label: "Last 15 minutes" },
  { value: "60", label: "Last hour" },
  { value: "1440", label: "Last 24 hours" },
  { value: "custom", label: "Custom range" },
];

function dateWithLocalTime(date: Date | undefined, time: string) {
  if (!date || !time) return undefined;
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  const result = new Date(date);
  result.setHours(hours, minutes, 0, 0);
  return result;
}

export function S3SourcePanel({
  source,
  dataset,
  onConfigure,
}: {
  source: NonNullable<StudioMeta["logs"]["s3"]>;
  dataset: ReturnType<typeof useS3Dataset>;
  onConfigure?: () => void;
}) {
  const rangeId = useId();
  const followId = useId();
  const [preset, setPreset] = useState("60");
  const [range, setRange] = useState<DateRange>();
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [startTime, setStartTime] = useState("00:00");
  const [endTime, setEndTime] = useState<string>();
  const [live, setLive] = useState(true);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const defaultEndTime = range?.to?.getTime() === today.getTime()
    ? `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`
    : "23:59";
  const from = dateWithLocalTime(range?.from, startTime);
  const to = dateWithLocalTime(range?.to, endTime ?? defaultEndTime);
  const customError = from && to
    ? from > to
      ? "End time must be at or after start time."
      : to.getTime() - from.getTime() > S3_MAX_RANGE_MS
        ? `Choose a range of up to ${S3_MAX_RANGE_DAYS} days.`
        : to > now
          ? "End time must be in the past."
          : undefined
    : undefined;
  const status = dataset.status,
    loading = dataset.pending || status?.state === "loading";
  const load = () => {
    if (preset === "custom") {
      if (from && to && !customError) {
        void dataset.open(from.toISOString(), to.toISOString(), false);
      }
    } else {
      const end = Date.now();
      void dataset.open(
        new Date(end - Number(preset) * 60_000).toISOString(),
        new Date(end).toISOString(),
        live,
      );
    }
  };
  return (
    <section
      aria-label="S3 source"
      className="mb-5 space-y-3 rounded-lg border border-border bg-card p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <Cloud className="size-4 shrink-0 text-muted-foreground" />
          <span className="break-all font-mono text-sm">{source.uri}</span>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {status ? (
            <span className="text-sm font-medium">
              {status.state === "loading"
                ? "Loading logs"
                : status.complete
                  ? "Complete snapshot"
                  : status.stale
                    ? "Stale · partial results"
                    : "Partial results"}
            </span>
          ) : null}
          {onConfigure ? (
            <Button variant="outline" size="sm" onClick={onConfigure}>
              <Settings2 />
              Configure S3
            </Button>
          ) : null}
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="grid gap-1 text-sm">
          <span id={rangeId}>Time range</span>
          <Select
            items={timeRanges}
            value={preset}
            onValueChange={(value) => {
              if (value !== null) setPreset(value);
            }}
          >
            <SelectTrigger aria-labelledby={rangeId} className="h-9 min-w-44 text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {timeRanges.map((range) => (
                <SelectItem key={range.value} value={range.value}>
                  {range.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {preset === "custom" ? (
          <>
            <div className="grid gap-1 text-sm">
              <span>Date range</span>
              <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
                <PopoverTrigger
                  className={buttonVariants({
                    variant: "outline",
                    className: "h-9 justify-start",
                  })}
                >
                  <CalendarDays className="text-muted-foreground" />
                  {range?.from ? formatCalendarDate(range.from) : "Choose date range"}
                  {range?.to && range.to.getTime() !== range.from?.getTime()
                    ? ` – ${formatCalendarDate(range.to)}`
                    : null}
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0">
                  <Calendar
                    mode="range"
                    autoFocus
                    selected={range}
                    onSelect={setRange}
                    defaultMonth={range?.from}
                    disabled={{ after: today }}
                    classNames={{
                      selected: "",
                      today: "inset-ring inset-ring-primary/40",
                      range_middle: "bg-muted",
                      day_button: "size-9 rounded-md text-xs font-medium hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50",
                      range_start: "rounded-l-md bg-primary text-primary-foreground [&>button:hover]:bg-primary",
                      range_end: "rounded-r-md bg-primary text-primary-foreground [&>button:hover]:bg-primary",
                    }}
                  />
                  <div className="flex justify-between border-t border-border p-2">
                    <Button size="sm" variant="ghost" onClick={() => setRange(undefined)} disabled={!range}>
                      Clear
                    </Button>
                    <Button size="sm" onClick={() => setCalendarOpen(false)}>Done</Button>
                  </div>
                </PopoverContent>
              </Popover>
            </div>
            <label className="grid gap-1 text-sm">
              Start time (local)
              <Input
                type="time"
                className="h-9"
                value={startTime}
                onChange={(event) => setStartTime(event.target.value)}
              />
            </label>
            <label className="grid gap-1 text-sm">
              End time (local)
              <Input
                type="time"
                className="h-9"
                value={endTime ?? defaultEndTime}
                onChange={(event) => setEndTime(event.target.value)}
              />
            </label>
          </>
        ) : (
          <label className="flex min-h-9 items-center gap-2 text-sm">
            <Checkbox aria-labelledby={followId} checked={live} onCheckedChange={setLive} />
            <span id={followId}>Follow new logs</span>
          </label>
        )}
        <Button
          onClick={load}
          disabled={loading || (preset === "custom" && (!from || !to || !!customError))}
        >
          Load logs
        </Button>
        {status && !loading ? (
          <Button
            variant="outline"
            onClick={() => void dataset.refresh()}
            disabled={status.state === "cancelled"}
          >
            <RefreshCw className="size-3.5" />
            Refresh
          </Button>
        ) : null}
        {status?.state === "loading" ? (
          <Button variant="outline" onClick={() => void dataset.cancel()}>
            Cancel loading
          </Button>
        ) : null}
        {status &&
        !status.complete &&
        status.state !== "loading" &&
        status.canLoadMore ? (
          <Button
            variant="outline"
            disabled={loading}
            onClick={() => void dataset.extend()}
          >
            Load more
          </Button>
        ) : null}
      </div>
      {preset === "custom" && customError ? (
        <p role="alert" className="text-sm text-level-error">{customError}</p>
      ) : null}
      <div
        role="status"
        aria-live="polite"
        className="space-y-1 text-sm text-muted-foreground"
      >
        {!status ? (
          <p>
            Select a time range, then load logs. No bucket requests have been
            made. Each load allows up to 16 MiB of downloads with the default
            configuration.
          </p>
        ) : (
          <>
            <p>
              Loaded range: {new Date(status.from).toLocaleString()} –{" "}
              {new Date(status.to).toLocaleString()}
            </p>
            <p>
              {status.loadedRecords.toLocaleString()} records loaded ·{" "}
              {formatBytes(status.downloadedBytes)} downloaded ·{" "}
              {status.cacheHits} cache hits · {status.listAttempts} LIST /{" "}
              {status.getAttempts} GET attempts
            </p>
            <p>
              {status.loadedObjects} batches loaded · {status.scannedHours}/
              {status.totalHours} hours discovered ·{" "}
              {status.lastSyncedAt
                ? `Last synced ${new Date(status.lastSyncedAt).toLocaleString()}`
                : "No completed synchronization yet"}
            </p>
            {!status.complete ? (
              <p className="font-medium text-foreground">
                Charts, counts, searches, and AI context cover the loaded
                records only.{" "}
                {status.reason ??
                  "Loading the selected range within its allowance."}
              </p>
            ) : null}
            {!status.canLoadMore &&
            !status.complete &&
            status.state !== "loading" ? (
              <p>
                Narrow the time range or increase the server read limits to
                inspect more records.
              </p>
            ) : null}
          </>
        )}
      </div>
      {dataset.error ? (
        <p role="alert" className="text-sm text-level-error">
          {dataset.error}
        </p>
      ) : null}
    </section>
  );
}
