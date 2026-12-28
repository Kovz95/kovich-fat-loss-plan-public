import { MutationCache, QueryClient, QueryFunction } from "@tanstack/react-query";

import { toast } from "@/hooks/use-toast";

/** A refused request. `message` is the server's own sentence when it sent one. */
export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const API_BASE = "__PORT_5000__".startsWith("__") ? "" : "__PORT_5000__";

async function throwIfResNotOk(res: Response) {
  // Session expired (password protection on): reload so the server shows the sign-in page.
  if (res.status === 401 && typeof window !== "undefined") {
    window.location.reload();
  }
  if (!res.ok) {
    const text = (await res.text()) || res.statusText;
    let said: unknown;
    try { said = JSON.parse(text)?.message; } catch { /* not JSON */ }
    throw new ApiError(res.status, typeof said === "string" && said ? said : `${res.status}: ${text}`);
  }
}

export async function apiRequest(
  method: string,
  url: string,
  data?: unknown | undefined,
): Promise<Response> {
  const res = await fetch(`${API_BASE}${url}`, {
    method,
    headers: data ? { "Content-Type": "application/json" } : {},
    body: data ? JSON.stringify(data) : undefined,
  });

  // Deleting something already deleted (another tab, another device) is done, not failed.
  if (method === "DELETE" && res.status === 404) return res;
  await throwIfResNotOk(res);
  return res;
}

type UnauthorizedBehavior = "returnNull" | "throw";
export const getQueryFn: <T>(options: {
  on401: UnauthorizedBehavior;
}) => QueryFunction<T> =
  ({ on401: unauthorizedBehavior }) =>
  async ({ queryKey }) => {
    const res = await fetch(`${API_BASE}${queryKey.join("/")}`);

    if (unauthorizedBehavior === "returnNull" && res.status === 401) {
      return null;
    }

    await throwIfResNotOk(res);
    return await res.json();
  };

export const queryClient = new QueryClient({
  mutationCache: new MutationCache({
    onError: (error, _vars, _ctx, mutation) => {
      // What we tried to change is gone, so what is on screen is out of date.
      if (error instanceof ApiError && error.status === 404) queryClient.invalidateQueries();
      // Saves without their own error message used to fail silently.
      if (!mutation.options.onError) toast({ title: "Not saved", description: error.message, variant: "destructive" });
    },
  }),
  defaultOptions: {
    queries: {
      queryFn: getQueryFn({ on401: "throw" }),
      refetchInterval: false,
      // Re-fetch when the tab/window regains focus so phone <-> laptop
      // stay in sync without a manual hard refresh. Combined with a finite
      // staleTime, this means every focus event invalidates cached queries
      // and re-pulls the current server state.
      refetchOnWindowFocus: true,
      staleTime: 30_000, // 30s — fresh enough to avoid hammering, stale enough to refetch on focus
      retry: false,
    },
    mutations: {
      retry: false,
    },
  },
});
