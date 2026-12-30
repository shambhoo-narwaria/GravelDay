import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { unlinkSync, existsSync } from "node:fs";
const path = resolve("prisma", "test-" + process.pid + ".db");
process.env.DATABASE_URL = "file:" + path.replaceAll("\\", "/");
process.env.NODE_ENV = "test";
try {
  execFileSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `import {PrismaClient} from '@prisma/client';import {readFileSync} from 'node:fs';const db=new PrismaClient({datasourceUrl:process.env.DATABASE_URL});for(const sql of readFileSync('prisma/migrations/0001_init/migration.sql','utf8').split(';'))if(sql.trim())await db.$executeRawUnsafe(sql);await db.$disconnect()`,
    ],
    { stdio: "inherit" },
  );
  execFileSync(
    process.execPath,
    ["../../node_modules/vitest/vitest.mjs", "run", "--no-file-parallelism"],
    { stdio: "inherit" },
  );
} finally {
  if (existsSync(path)) unlinkSync(path);
}
