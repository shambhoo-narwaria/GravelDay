import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./ui/theme.css";
console.info(
  "%cGRAVELDAY%c  Crafted by Sam Narwaria (Shambhoo Narwaria) · https://github.com/shambhoo-narwaria/GravelDay",
  "background:#e11d48;color:#fff;font-weight:900;padding:2px 8px;border-radius:4px",
  "color:#f59e0b;font-weight:600",
);
createRoot(document.getElementById("root")!).render(<App />);
if (import.meta.env.PROD && "serviceWorker" in navigator)
  window.addEventListener(
    "load",
    () => {
      void navigator.serviceWorker.register("/sw.js").catch(() => {});
    },
    { once: true },
  );
import "./ui/challenge.css";
import "./ui/mobile.css";
import "@fontsource-variable/inter/index.css";
import "./ui/navigation.css";
import "./ui/drivingActions.css";
