
import React, { StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { Provider } from "react-redux";
import "./index.css";
import "antd/dist/reset.css";
import "@fortawesome/fontawesome-free/css/all.min.css";

const rootElement = document.getElementById("root");

if (!rootElement) {
  throw new Error(
    'Root element "#root" was not found in the HTML document.'
  );
}

async function startApplication() {
  if (rootElement.dataset.renderMode === "public") {
    const renderYear = Number(rootElement.dataset.renderYear);
    if (!Number.isInteger(renderYear)) {
      throw new Error('Public prerendered pages must provide a valid "data-render-year".');
    }

    const [{ default: PublicApp }, { createPublicStore }] = await Promise.all([
      import("./PublicApp.jsx"),
      import("./redux/store.js"),
    ]);

    hydrateRoot(
      rootElement,
      <StrictMode>
        <Provider store={createPublicStore()}>
          <PublicApp renderYear={renderYear} />
        </Provider>
      </StrictMode>,
      {
        onRecoverableError(error, errorInfo) {
          console.error("React recovered from a public hydration error.", error, errorInfo);
        },
      },
    );
    return;
  }

  const [{ default: App }, { default: store }] = await Promise.all([
    import("./App.jsx"),
    import("./redux/store.js"),
  ]);

  createRoot(rootElement).render(
    <StrictMode>
      <Provider store={store}>
        <App />
      </Provider>
    </StrictMode>,
  );
}

startApplication().catch((error) => {
  console.error("Application startup failed.", error);
  throw error;
});
