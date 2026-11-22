import { QueryClient } from "@tanstack/react-query";
import { ApiError } from "./api";

/** Temporary failures worth another attempt; anything the server decided
 *  deliberately (validation, sign-in, access, conflict) is its answer. */
export function retryableRead(error: unknown) {
  if (!(error instanceof ApiError)) return false;
  return error.status === 0 || error.status === 429 || error.status >= 500;
}

let browserClient: QueryClient | undefined;

export function getQueryClient() {
  if (typeof window === "undefined") return createQueryClient();
  return (browserClient ??= createQueryClient());
}

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        retry: (failureCount, error) =>
          failureCount < 3 && retryableRead(error),
        refetchOnWindowFocus: false,
      },
      // Writes are never repeated on their own; the save queue offers a retry.
      mutations: { retry: false, networkMode: "always" },
    },
  });
}
