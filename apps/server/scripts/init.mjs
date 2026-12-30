import { closeSync, openSync } from "node:fs";
// On Windows the Prisma schema engine can fail if the SQLite file does not exist yet.
closeSync(openSync(new URL("../prisma/dev.db", import.meta.url), "a"));
