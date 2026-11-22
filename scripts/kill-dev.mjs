// Stops this checkout's development servers (Next.js frontend and FastAPI backend) only.
// Other projects, other checkouts and the database container keep running.
import { execFileSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const root = realpathSync(join(dirname(fileURLToPath(import.meta.url)), ".."));
const frontend = realpathSync(join(root, "frontend"));
const backend = realpathSync(join(root, "backend"));

function workingDirectory(pid) {
  try {
    const output = execFileSync("lsof", ["-a", "-p", String(pid), "-d", "cwd", "-Fn"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    const path = output
      .split("\n")
      .find((line) => line.startsWith("n"))
      ?.slice(1);
    return path ? realpathSync(path) : null;
  } catch (error) {
    if (error.code === "ENOENT") throw error;
    return null;
  }
}

function running(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (error.code !== "ESRCH") throw error;
    return false;
  }
}

const processes = execFileSync("ps", ["-ax", "-o", "pid=,ppid=,command="], { encoding: "utf8" })
  .split("\n")
  .flatMap((line) => {
    const match = line.match(/^\s*(\d+)\s+(\d+)\s+(.+)$/);
    return match ? [{ pid: Number(match[1]), parent: Number(match[2]), command: match[3] }] : [];
  });

// A server belongs to this checkout only when it runs from this checkout's folders.
const servers = processes.filter(({ pid, command }) => {
  const next =
    /^next-server\b/.test(command) ||
    (/^(?:\S*\/)?node\s/.test(command) && /(?:^|\/)next\s+dev\b/.test(command));
  const api =
    /^(?:\S*\/)?(?:uv|python[\d.]*)\s/.test(command) &&
    /(?:^|\s|\/)uvicorn\s+app\.main:app\b/.test(command);
  if (!next && !api) return false;
  const cwd = workingDirectory(pid);
  return next ? cwd === frontend : cwd === backend || cwd === root;
});

// Signal server parents so Next/Uvicorn can shut down their own reload children.
const owned = new Set(servers.map(({ pid }) => pid));
for (let size = -1; size !== owned.size; ) {
  size = owned.size;
  for (const child of processes) if (owned.has(child.parent)) owned.add(child.pid);
}
for (const server of servers.filter(({ parent }) => !owned.has(parent))) {
  try {
    process.kill(server.pid, "SIGTERM");
  } catch (error) {
    if (error.code !== "ESRCH") throw error;
  }
}

const deadline = Date.now() + 10000;
while ([...owned].some(running) && Date.now() < deadline) await setTimeout(200);
const remaining = [...owned].filter(running);
if (remaining.length) {
  console.error(
    `TaskBoard processes still shutting down: ${remaining.join(", ")}. Run pnpm kill again.`,
  );
  process.exitCode = 1;
} else {
  console.log(
    servers.length
      ? "Stopped TaskBoard frontend and backend."
      : "TaskBoard frontend and backend are not running.",
  );
}
