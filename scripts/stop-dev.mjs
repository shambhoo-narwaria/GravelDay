import { execFileSync } from "node:child_process";
import process from "node:process";

const ports = [5173, 4000];

function listeningPids() {
  if (process.platform === "win32") {
    const output = execFileSync("netstat", ["-ano", "-p", "tcp"], {
      encoding: "utf8",
    });
    return output
      .split(/\r?\n/)
      .filter((line) => /\bLISTENING\s+\d+\s*$/.test(line))
      .filter((line) => ports.some((port) => line.includes(`:${port} `)))
      .map((line) => Number(line.trim().split(/\s+/).at(-1)))
      .filter(Number.isInteger);
  }

  const output = execFileSync("sh", ["-lc", "for p in 5173 4000; do lsof -tiTCP:$p -sTCP:LISTEN 2>/dev/null; done"], {
    encoding: "utf8",
  });
  return output
    .split(/\r?\n/)
    .map((value) => Number(value.trim()))
    .filter(Number.isInteger);
}

const pids = [...new Set(listeningPids())].filter((pid) => pid !== process.pid);
for (const pid of pids) {
  try {
    process.kill(pid);
  } catch {
    // The process may have exited after the port scan.
  }
}

if (pids.length) console.log(`Stopped dev processes: ${pids.join(", ")}`);
else console.log("No dev servers were running.");
