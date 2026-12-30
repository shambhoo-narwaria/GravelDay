import { payout } from "./rewards";
import { db } from "../db";
await payout(process.argv[2] ? Date.parse(process.argv[2]) : Date.now());
await db.$disconnect();
