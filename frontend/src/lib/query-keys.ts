/**
 * Cache keys for workspace data. Everything an account can see sits under
 * one prefix, so signing out clears it in one call.
 */
export const CACHE_ROOT = "taskboard";

export const keys = {
  all: () => [CACHE_ROOT] as const,
  state: () => [CACHE_ROOT, "state"] as const,
  adminPeople: () => [CACHE_ROOT, "admin-people"] as const,
  accounts: () => [CACHE_ROOT, "accounts"] as const,
  audit: () => [CACHE_ROOT, "audit"] as const,
  notifications: () => [CACHE_ROOT, "notifications"] as const,
};
