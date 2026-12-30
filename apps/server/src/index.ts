import { build } from "./app";
import { payout } from "./jobs/rewards";
import { utc } from "@gravelday/shared";
let paid = "";
async function settle() {
  if (paid !== utc()) {
    await payout();
    paid = utc();
  }
}
void settle().catch(console.error);
setInterval(() => void settle().catch(console.error), 60000).unref();
const app = await build();
console.log(
  await app.listen({
    host: "127.0.0.1",
    port: Number(process.env.PORT || 4000),
  }),
);
