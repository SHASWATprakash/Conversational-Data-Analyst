import React from "react";
import { createRoot } from "react-dom/client";

function App(): React.JSX.Element {
  return (
    <main>
      <h1>Conversational Data Analyst</h1>
      <p>Your banking analytics workspace is ready.</p>
    </main>
  );
}

const rootElement = document.getElementById("root");
if (!rootElement) {
  throw new Error("Root element not found");
}

createRoot(rootElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
