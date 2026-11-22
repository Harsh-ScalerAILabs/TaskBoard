import { publicOrigin } from "@/lib/auth";
import { LoginScreen } from "@/features/auth/login-screen";
import { WeeklySheet } from "@/features/sheet/weekly-sheet";
import { readState } from "@/lib/server-access";

export default async function Home() {
  // The API checks the session and the account's access on every read.
  const state = await readState();
  if (!state)
    return <LoginScreen signInUrl={`${publicOrigin}/api/v1/auth/google`} />;
  return <WeeklySheet initial={state} />;
}
