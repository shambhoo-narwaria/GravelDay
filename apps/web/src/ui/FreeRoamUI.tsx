import { StoryTimeline } from "./StoryUI";
import { modes } from "../engine/story/GameModeManager";
import { useEffect, useState } from "react";
import { Credit, MapScreen, FreeRoamHUD } from "./FreeRoamHUD";
import { game as g, modal } from "../store";
import { base, type Atlas } from "../engine/freeRoam/mapData";
import { Streets } from "../engine/freeRoam/Navigation";
export default function FreeRoamUI() {
  const [atlas, set] = useState<Atlas | undefined>(g.roam?.atlas);
  const [error, fail] = useState(false);
  useEffect(() => {
    if (atlas) return;
    const controller = new AbortController();
    Promise.all(
      ["manifest", "overview", "routes"].map((name) =>
        fetch(base + name + ".json", { signal: controller.signal })
          .then((r) => {
            if (!r.ok) throw Error("Map missing");
            return r.json();
          })
          .catch((e) => {
            if (name === "routes") return undefined;
            throw e;
          }),
      ),
    )
      .then(([manifest, overview, routes]) => {
        if (!manifest.availableTiles?.length || !overview.roads)
          throw Error("Map incomplete");
        if (!controller.signal.aborted)
          set({
            manifest,
            overview,
            streets: routes?.ways ? new Streets(routes) : undefined,
          });
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true);
      });
    return () => controller.abort();
  }, [atlas]);
  if (g.roam) return <FreeRoamHUD session={g.roam} />;
  if (atlas && modes.mode === "STORY") return <StoryTimeline atlas={atlas} />;
  if (atlas) return <MapScreen atlas={atlas} />;
  return (
    <section className="shade roam-loader">
      <div>
        <h2>Free Roam</h2>
        <p>
          {error
            ? "Map unavailable. Bake a region with pnpm map:fetch:city --region quick."
            : "Loading Bengaluru…"}
        </p>
        <Credit />
        <button onClick={() => modal()}>Back</button>
      </div>
    </section>
  );
}
