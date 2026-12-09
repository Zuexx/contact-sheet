import "./localeInit";
import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource/noto-sans-tc/500.css";
import "@fontsource/noto-sans-tc/700.css";
import "./styles/app.css";
import App from "./App";
import { commands } from "./ipc/bindings";
import { describeUncaught, type Uncaught } from "./uncaught";

const report = (event: Uncaught) => {
  commands.reportFrontendError(describeUncaught(event)).catch(() => {});
};
window.addEventListener("error", report);
window.addEventListener("unhandledrejection", report);

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
