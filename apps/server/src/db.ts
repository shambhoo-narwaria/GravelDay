import { PrismaClient, type Prisma } from "@prisma/client";
export const db = new PrismaClient({
  datasourceUrl: process.env.DATABASE_URL || "file:./dev.db",
});
export type Tx = Prisma.TransactionClient;
