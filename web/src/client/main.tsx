import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import "@fontsource-variable/manrope";
import "@fontsource-variable/fraunces/wght.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/600.css";

import { App } from "./App";
import { registerPwa } from "./pwa/register";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/layout.css";
import "./styles/components.css";
import "./styles/editorial-system.css";
import "./styles/editorial.css";
import "./styles/practice.css";
import "./styles/own-material.css";
import "./styles/progress.css";
import "./styles/vocabulary.css";
import "./styles/review.css";
import "./styles/editorial-indexes.css";
import "./styles/learning-flow.css";

const root = document.getElementById("root");

if (!root) {
  throw new Error("Application root element is missing");
}

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

registerPwa();
