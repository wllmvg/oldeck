import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "@tabler/icons-webfont/dist/tabler-icons.min.css";
import "./styles.css";
import { Deck } from "./Deck";
import { Desktop } from "./Desktop";
import { Editor } from "./edit/Editor";
import { strings } from "./i18n";
import { Pair } from "./Pair";
import type { Me } from "./types";

// the last theme the agent sent, so a reload does not flash the default one first
const savedTheme = localStorage.getItem("oldeck-theme");
if (savedTheme) document.documentElement.dataset.theme = savedTheme;

// the panel followed the PC to its new address (agent.ts): sign in with the key it kept, and take it out of the URL
const moveKey = /^#move=([0-9a-f]{64})$/.exec(location.hash)?.[1];
if (moveKey) history.replaceState(null, "", location.pathname + location.search);
const moved = moveKey
  ? fetch("/api/move", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: moveKey }) }).catch(() => null)
  : Promise.resolve(null);

function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [netError, setNetError] = useState(false);
  const load = () =>
    moved
      .then(() => fetch("/api/me"))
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
  // with ?pin= the PC is pairing itself right now (Pair reads it)
  if (!me.paired && me.local && !new URLSearchParams(location.search).has("pin")) {
    location.replace("/pair"); // the PC pairs itself there with one click
    return null;
  }
  if (!me.paired) return <Pair t={t} onDone={load} />;
  if (me.local) return <Desktop t={t} locale={locale} pcName={me.pcName} onUnpaired={load} />;
  return <Deck t={t} locale={locale} pcName={me.pcName} onUnpaired={load} />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
