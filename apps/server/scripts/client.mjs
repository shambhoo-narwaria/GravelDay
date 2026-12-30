import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const require = createRequire(import.meta.url);
// Avoid replacing the native engine while the development server is using it on Windows.
let current = false;
try {
  const resolveClient = createRequire(require.resolve("@prisma/client"));
  const generated = resolveClient.resolve(".prisma/client/schema.prisma");
  const text = (path) => readFileSync(path, "utf8").replaceAll("\r", "").trim();
  current = text(generated) === text("prisma/schema.prisma");
} catch {}
if (!current)
  execFileSync(
    process.execPath,
    [require.resolve("prisma/build/index.js"), "generate"],
    { stdio: "inherit" },
  );
