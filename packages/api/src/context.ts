export async function createContext({
  req,
  resHeaders = new Headers(),
}: { req: Request; resHeaders?: Headers }): Promise<{
  session: null;
  localStudioRequest?: { req: Request; url: URL; resHeaders: Headers };
}> {
  const url = new URL(req.url);
  // Restrict browser-supplied connection settings to the local Studio origin.
  const isLocalStudioRequest =
    req.method === "POST" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
    req.headers.get("host") === url.host &&
    req.headers.get("origin") === url.origin;
  return { session: null, localStudioRequest: isLocalStudioRequest ? { req, url, resHeaders } : undefined };
}

export type Context = Awaited<ReturnType<typeof createContext>>;
