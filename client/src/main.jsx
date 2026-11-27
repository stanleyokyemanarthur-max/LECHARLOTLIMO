
import React, { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { Provider } from "react-redux";

import App from "./App.jsx";
import store from "./redux/store.js";


import "./index.css";
import "antd/dist/reset.css";


import "@fortawesome/fontawesome-free/css/all.min.css";


const rootElement = document.getElementById("root");

if (!rootElement) {
  throw new Error(
    'Root element "#root" was not found in the HTML document.'
  );
}

// Initialize React application
createRoot(rootElement).render(
  <StrictMode>
    <Provider store={store}>
      <App />
    </Provider>
  </StrictMode>
);
