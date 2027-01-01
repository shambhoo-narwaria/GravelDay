import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./ui/theme.css";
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
