import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";

createRoot(document.getElementById("root")!).render(<App />);

// Keep the opening screen for a moment so it does not just flash, then fade it out.
const loader = document.getElementById("loader");
if (loader)
  setTimeout(
    () => {
      loader.classList.add("done");
      setTimeout(() => loader.remove(), 400);
    },
    Math.max(0, 1800 - performance.now()),
  );
if (
  "serviceWorker" in navigator &&
  location.protocol !== "file:" &&
  !import.meta.env.DEV
)
  navigator.serviceWorker.register("/sw.js");
