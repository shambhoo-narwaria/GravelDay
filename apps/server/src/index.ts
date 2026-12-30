import { build } from "./app";
import { payout } from "./jobs/rewards";
import { rallyDate } from "@gravelday/shared";
let paid = "";
async function settle() {
  if (paid !== rallyDate()) {
    await payout();
    paid = rallyDate();
  }
}
void settle().catch(console.error);
setInterval(() => void settle().catch(console.error), 60000).unref();
const app = await build();
console.log(
  await app.listen({
    host: process.env.NODE_ENV === "production" ? "127.0.0.1" : "0.0.0.0",
    port: Number(process.env.PORT || 4000),
  }),
);
