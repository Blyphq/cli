import { useId, useRef, useState, type FormEvent } from "react";
import { ChevronDown } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { RouterOutputs } from "@/lib/studio";
import { useTRPCClient } from "@/utils/trpc";

export type S3SetupConnection = RouterOutputs["studio"]["configureS3Source"];

export function S3SetupDialog({
  open,
  source,
  onOpenChange,
  onConfigured,
}: {
  open: boolean;
  source?: S3SetupConnection;
  onOpenChange(open: boolean): void;
  onConfigured(source: S3SetupConnection): void;
}) {
  const client = useTRPCClient();
  const bucketInput = useRef<HTMLInputElement>(null);
  const pathStyleId = useId();
  const storeInCookieId = useId();
  const cookieHintId = useId();
  const [connection, setConnection] = useState({
    uri: source?.uri ?? "",
    region: source?.region ?? "",
    endpoint: source?.endpoint ?? "",
    forcePathStyle: source?.forcePathStyle ?? false,
    storeInCookie: source?.storeInCookie ?? false,
  });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  function changeOpen(next: boolean) {
    if (pending) return;
    setError("");
    onOpenChange(next);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    const read = (name: string) => String(form.get(name) ?? "").trim();
    const accessKeyId = read("accessKeyId");
    const secretAccessKey = read("secretAccessKey");
    const sessionToken = read("sessionToken");
    const hasCredentials = Boolean(accessKeyId || secretAccessKey || sessionToken);
    if (hasCredentials && (!accessKeyId || !secretAccessKey)) {
      setError("Enter both an access key ID and a secret access key.");
      return;
    }

    setPending(true);
    setError("");
    try {
      const source = await client.studio.configureS3Source.mutate({
        ...connection,
        region: connection.region.trim() || undefined,
        endpoint: connection.endpoint.trim() || undefined,
        credentials: hasCredentials
          ? { accessKeyId, secretAccessKey, sessionToken: sessionToken || undefined }
          : undefined,
      });
      setConnection((current) => ({ ...current, uri: source.uri }));
      onConfigured(source);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not configure the bucket.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-xl p-5 sm:p-6"
        initialFocus={bucketInput}
      >
        <DialogTitle className="font-heading text-lg font-semibold">
          Configure an S3 bucket
        </DialogTitle>
        <DialogDescription className="mt-1 text-sm">
          Choose where Blyp writes your logs. Studio reads the bucket when you load a time range.
        </DialogDescription>
        <form
          className="mt-5 space-y-4"
          onSubmit={submit}
          onChange={() => setError("")}
          autoComplete="off"
        >
          <label className="grid gap-1.5 text-sm font-medium">
            Bucket URI
            <Input
              ref={bucketInput}
              required
              spellCheck={false}
              placeholder="s3://my-bucket/app/production"
              value={connection.uri}
              onChange={(event) => setConnection({ ...connection, uri: event.target.value })}
            />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            <span>Region <span className="font-normal text-muted-foreground">(optional)</span></span>
            <Input
              spellCheck={false}
              placeholder="e.g. us-east-1 or auto for R2"
              value={connection.region}
              onChange={(event) => setConnection({ ...connection, region: event.target.value })}
            />
          </label>
          <details className="border-y border-border py-3 text-sm">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-sm font-medium focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
              Endpoint and credentials
              <ChevronDown aria-hidden className="size-4 text-muted-foreground in-[details[open]]:rotate-180" />
            </summary>
            <div className="mt-3 space-y-3">
              <label className="grid gap-1.5 font-medium">
                S3 endpoint (optional)
                <Input
                  type="url"
                  spellCheck={false}
                  placeholder="https://s3.example.com"
                  value={connection.endpoint}
                  onChange={(event) => setConnection({ ...connection, endpoint: event.target.value })}
                />
              </label>
              <label className="flex min-h-8 items-center gap-2">
                <Checkbox
                  aria-labelledby={pathStyleId}
                  checked={connection.forcePathStyle}
                  onCheckedChange={(forcePathStyle) => setConnection({ ...connection, forcePathStyle })}
                />
                <span id={pathStyleId}>Use path-style URLs</span>
              </label>
              <p className="text-muted-foreground">
                Leave the keys blank to use your AWS environment or profile.
              </p>
              <label className="grid gap-1.5 font-medium">
                Access key ID
                <Input name="accessKeyId" spellCheck={false} />
              </label>
              <label className="grid gap-1.5 font-medium">
                Secret access key
                <Input name="secretAccessKey" type="password" autoComplete="new-password" />
              </label>
              <label className="grid gap-1.5 font-medium">
                Session token (optional)
                <Input name="sessionToken" type="password" autoComplete="new-password" />
              </label>
            </div>
          </details>
          <div className="grid gap-1.5 text-sm">
            <label className="flex min-h-8 items-center gap-2 font-medium">
              <Checkbox
                aria-labelledby={storeInCookieId}
                aria-describedby={cookieHintId}
                checked={connection.storeInCookie}
                onCheckedChange={(storeInCookie) => setConnection({ ...connection, storeInCookie })}
              />
              <span id={storeInCookieId}>Store content in cookie</span>
            </label>
            <p id={cookieHintId} className="text-muted-foreground">
              Restore these settings and any entered keys after refreshing. Only this running Studio can decrypt the cookie.
            </p>
          </div>
          {error ? <p role="alert" className="text-sm text-level-error">{error}</p> : null}
          <div className="flex justify-end gap-2">
            <DialogClose render={<Button variant="outline" />} disabled={pending}>
              Cancel
            </DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? "Setting up…" : "Use bucket"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
