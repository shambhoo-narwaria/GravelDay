import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./ui/theme.css";
createRoot(document.getElementById("root")!).render(<App />);
if (import.meta.env.PROD && "serviceWorker" in navigator)
  void navigator.serviceWorker.register("/sw.js").catch(() => {});
import "./ui/challenge.css";
import "./ui/mobile.css";
