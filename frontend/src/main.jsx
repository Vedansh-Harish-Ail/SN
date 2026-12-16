import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ClerkProvider } from "@clerk/react";
import App from "./App.jsx";
import { AnimatedToastProvider } from "./components/AnimatedToast.jsx";
import "./index.css";

const PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;
const PROXY_URL = import.meta.env.VITE_CLERK_PROXY_URL;

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}

createRoot(document.getElementById("root")).render(
  <StrictMode>
    {PUBLISHABLE_KEY ? (
      <ClerkProvider
        publishableKey={PUBLISHABLE_KEY}
        proxyUrl={PROXY_URL || undefined}
        afterSignOutUrl="/"
      >
        <AnimatedToastProvider>
          <App />
        </AnimatedToastProvider>
      </ClerkProvider>
    ) : (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md rounded-xl bg-white p-6 shadow-sm border border-slate-200 text-center">
          <h1 className="text-lg font-semibold text-slate-900">Swami Nilaya</h1>
          <p className="mt-2 text-sm text-slate-600">
            Missing <code className="bg-slate-100 px-1.5 py-0.5 rounded">VITE_CLERK_PUBLISHABLE_KEY</code> in{" "}
            <code className="bg-slate-100 px-1.5 py-0.5 rounded">frontend/.env</code>.
          </p>
        </div>
      </div>
    )}
  </StrictMode>
);
