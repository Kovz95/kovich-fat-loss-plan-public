import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import { refreshAlerts } from "@/lib/push";

if (!window.location.hash) {
  window.location.hash = "#/";
}

// Closed-app alerts for the rest timer: start the service worker and, if this
// device already has alerts on, hand the server its address again.
void refreshAlerts();

createRoot(document.getElementById("root")!).render(<App />);
