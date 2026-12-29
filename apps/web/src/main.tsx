import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";
import { applyTheme, loadThemePreference } from "./theme";

applyTheme(loadThemePreference());

if ("serviceWorker" in navigator) {
  // Atualização sozinha: o aparelho não pode ficar preso num bundle
  // antigo (foi o que segurou a correção da data do Histórico).
  // Registra sem cache HTTP do sw.js, confere atualização ao abrir e
  // ao voltar para o app, e recarrega uma vez quando a versão nova
  // assume — sem a pessoa precisar limpar cache na mão.
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloading = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController || reloading) return;
    reloading = true;
    window.location.reload();
  });
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("/sw.js", { updateViaCache: "none" })
      .then((registration) => {
        void registration.update().catch(() => undefined);
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible") {
            void registration.update().catch(() => undefined);
          }
        });
      })
      .catch(() => undefined);
  });
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
