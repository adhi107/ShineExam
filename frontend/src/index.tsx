import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { SecurityProvider } from "./security";
import "./index.css";
import { installAndroidIntegration, installSessionTransport } from "./platform/android";
import { getApiBase } from "./services/api";

installSessionTransport(getApiBase());
installAndroidIntegration();

const root = ReactDOM.createRoot(
  document.getElementById("root") as HTMLElement
);
root.render(
  <React.StrictMode>
    <BrowserRouter>
      <SecurityProvider>
        <App />
      </SecurityProvider>
    </BrowserRouter>
  </React.StrictMode>
);
