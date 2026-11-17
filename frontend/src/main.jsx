import React from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "@/app/App.jsx";
import "@/styles/tokens.css";
import "@/styles.css";
import "@/styles/yagona-ui.css";
// Last: site-wide responsive and UI/UX safety rules.
import "@/styles/responsive.css";

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
);
