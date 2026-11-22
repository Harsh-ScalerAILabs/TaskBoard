"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api } from "./api";
import { keys } from "./query-keys";
import type { Account, AdminPeople, WorkspaceState } from "./types";

export const fetchState = () => api<WorkspaceState>("/state");

export function useAdminPeople(revision: number) {
  return useQuery({
    queryKey: [...keys.adminPeople(), revision],
    queryFn: () => api<AdminPeople>("/admin/people"),
    placeholderData: keepPreviousData,
  });
}

export function useAccounts(enabled: boolean, revision: number) {
  return useQuery({
    queryKey: [...keys.accounts(), revision],
    queryFn: () => api<Account[]>("/users"),
    enabled,
    placeholderData: keepPreviousData,
  });
}
