import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "@tabler/icons-webfont/dist/tabler-icons.min.css";
import "./styles.css";
import { Deck } from "./Deck";
import { Editor } from "./edit/Editor";
import { strings } from "./i18n";
import { Pair } from "./Pair";
import type { Me } from "./types";

function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [netError, setNetError] = useState(false);
  const load = () =>
    fetch("/api/me")
      .then((r) => r.json())
      .then((m: Me) => {
        setNetError(false);
        setMe(m);
      })
      .catch(() => setNetError(true));
  useEffect(() => {
    load();
  }, []);

  const { t, locale } = strings(me?.lang);
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  if (netError) return <p className="center">{t.netError}</p>;
  if (!me) return <p className="center">{t.loading}</p>;
  // the editor needs no pairing: the agent only serves it to the PC itself
  if (location.pathname === "/edit") return <Editor t={t} pcName={me.pcName} />;
  if (!me.paired) return <Pair t={t} onDone={load} />;
  return <Deck t={t} locale={locale} pcName={me.pcName} onUnpaired={load} />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
