import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { App } from "./App";
import { PassportProvider } from "./state/PassportContext";
import { StatusProvider } from "./state/StatusContext";
import "./styles.css";

const container = document.getElementById("root");
if (!container) {
  throw new Error("Signet could not find the #root element.");
}

createRoot(container).render(
  <BrowserRouter>
    <StatusProvider>
      <PassportProvider>
        <App />
      </PassportProvider>
    </StatusProvider>
  </BrowserRouter>,
);
