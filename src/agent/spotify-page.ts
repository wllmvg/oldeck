import { redirectUri, type Spotify } from "./spotify";

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The PC-only page that connects a Spotify account: paste the Client ID, then approve oldeck at Spotify. */
export function spotifyPage(o: { spotify: Spotify; port: number; spanish: boolean; message?: string; error?: string }): string {
  const s = (es: string, en: string) => (o.spanish ? es : en);
  const { spotify } = o;
  const redirect = redirectUri(o.port);
  const steps = spotify.connected()
    ? `<p class="ok">${spotify.user() ? `${s("Conectado como", "Connected as")} <b>${esc(spotify.user())}</b>.` : s("Conectado.", "Connected.")} ${s("Ya puedes usar la página de Spotify en el panel.", "The Spotify page on the panel is ready.")}</p>
<form method="post" action="/spotify/disconnect"><button class="ghost">${s("Desconectar", "Disconnect")}</button></form>`
    : `<ol>
<li>${s("Abre", "Open")} <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noreferrer">developer.spotify.com/dashboard</a> ${s("e inicia sesión con tu cuenta de Spotify.", "and sign in with your Spotify account.")}</li>
<li>${s("Crea una app (nombre y descripción a tu gusto). En <b>Redirect URIs</b> pon exactamente:", "Create an app (any name and description). Under <b>Redirect URIs</b> put exactly:")}<br><code>${redirect}</code><br>${s("y marca <b>Web API</b>.", "and tick <b>Web API</b>.")}</li>
<li>${s("Copia el <b>Client ID</b> de la app y pégalo aquí. El Client Secret no hace falta.", "Copy the app's <b>Client ID</b> and paste it here. The Client Secret is not needed.")}</li>
</ol>
<form method="post" action="/spotify/client"><label>Client ID<input name="clientId" value="${esc(spotify.clientId())}" required pattern="[0-9a-fA-F]{32}" autocomplete="off" spellcheck="false"></label><button>${s("Guardar", "Save")}</button></form>
${spotify.clientId() ? `<a class="go" href="/spotify/login">${s("Conectar con Spotify", "Connect with Spotify")}</a>` : ""}`;
  return `<!doctype html><html lang="${o.spanish ? "es" : "en"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>oldeck · Spotify</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#000;color:#EDEDED;font:16px/1.5 system-ui,sans-serif}
main{max-width:560px;padding:32px}h1{font-size:24px;font-weight:600;margin:0 0 16px}a{color:#22D3EE}code{display:inline-block;margin:6px 0;padding:4px 8px;border-radius:6px;background:#141414;user-select:all}
li{margin-bottom:12px;color:#BDBDBD}form{display:flex;gap:8px;align-items:end;margin:16px 0}label{flex:1;display:grid;gap:6px;font-size:13px;color:#9A9A9A}
input{min-height:44px;padding:0 12px;border:1px solid #2a2a2a;border-radius:10px;background:#141414;color:#EDEDED;font:inherit}
button,.go{min-height:44px;padding:0 16px;border:0;border-radius:10px;background:#22D3EE;color:#000;font:inherit;font-weight:500;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center}
.ghost{background:#141414;color:#EDEDED}.ok{color:#34D399}.err{color:#F87171}.note{font-size:13px;color:#9A9A9A}</style></head>
<body><main><h1>${s("Conectar Spotify", "Connect Spotify")}</h1>
${o.message ? `<p class="ok">${esc(o.message)}</p>` : ""}${o.error ? `<p class="err">${esc(o.error)}</p>` : ""}
${steps}
<p class="note">${s("El acceso se guarda solo en este PC. Controlar la reproducción requiere Spotify Premium.", "Access is stored on this PC only. Controlling playback needs Spotify Premium.")}</p>
</main></body></html>`;
}
