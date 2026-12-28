import { start } from "./start";
import "./styles.css";

start(location.pathname, document.getElementById("root")!);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  // Registration failure must never break the app.
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}
