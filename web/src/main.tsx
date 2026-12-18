import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { pluginRegistry } from "@saas-basics/plugin-sdk";
import { realEstatePlugin } from "@saas-basics/plugin-real-estate";
import "./styles/app.css";
import { App } from "./App";

pluginRegistry.register(realEstatePlugin);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
