import { discordRedirect, type Discord } from "./discord";

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The PC-only page that links the Discord app on this PC: paste the app's ID and secret, then accept in Discord. */
export function discordPage(o: { discord: Discord; port: number; spanish: boolean; message?: string; error?: string }): string {
  const s = (es: string, en: string) => (o.spanish ? es : en);
  const { discord } = o;
  const linked = discord.linked();
  const steps = linked
    ? `<p class="ok">${discord.user() ? `${s("Conectado como", "Connected as")} <b>${esc(discord.user())}</b>.` : s("Conectado.", "Connected.")} ${s("Ya puedes ver tu llamada en el panel.", "Your call now shows on the panel.")}</p>
<form method="post" action="/discord/disconnect"><button class="ghost">${s("Desconectar", "Disconnect")}</button></form>`
    : `<ol>
<li>${s("Abre", "Open")} <a href="https://discord.com/developers/applications" target="_blank" rel="noreferrer">discord.com/developers/applications</a> ${s("y crea una aplicación (nombre a tu gusto).", "and create an application (any name).")}</li>
<li>${s("En <b>OAuth2</b>, añade este Redirect y guarda:", "Under <b>OAuth2</b>, add this redirect and save:")}<br><code>${discordRedirect(o.port)}</code></li>
<li>${s("Copia el <b>Client ID</b> y el <b>Client Secret</b> (botón Reset Secret) y pégalos aquí.", "Copy the <b>Client ID</b> and the <b>Client Secret</b> (Reset Secret button) and paste them here.")}</li>
</ol>
<form method="post" action="/discord/app"><label>Client ID<input name="clientId" value="${esc(discord.clientId())}" required pattern="\\d{17,21}" autocomplete="off" spellcheck="false"></label>
<label>Client Secret<input name="clientSecret" type="password" required autocomplete="off" spellcheck="false" placeholder="${discord.configured() ? s("guardado", "saved") : ""}"></label><button>${s("Guardar", "Save")}</button></form>
${discord.configured() ? `<form method="post" action="/discord/connect"><button>${s("Conectar con Discord", "Connect with Discord")}</button></form><p class="note">${s("Discord abrirá una ventana de autorización: acéptala. Tienes 2 minutos.", "Discord opens an authorization window: accept it. You have 2 minutes.")}</p>` : ""}`;
  return `<!doctype html><html lang="${o.spanish ? "es" : "en"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>oldeck · Discord</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#000;color:#EDEDED;font:16px/1.5 system-ui,sans-serif}
main{max-width:600px;padding:32px}h1{font-size:24px;font-weight:600;margin:0 0 16px}a{color:#22D3EE}code{display:inline-block;margin:6px 0;padding:4px 8px;border-radius:6px;background:#141414;user-select:all}
li{margin-bottom:12px;color:#BDBDBD}form{display:flex;flex-wrap:wrap;gap:8px;align-items:end;margin:16px 0}label{flex:1 1 200px;display:grid;gap:6px;font-size:13px;color:#9A9A9A}
input{min-height:44px;padding:0 12px;border:1px solid #2a2a2a;border-radius:10px;background:#141414;color:#EDEDED;font:inherit}
button{min-height:44px;padding:0 16px;border:0;border-radius:10px;background:#22D3EE;color:#000;font:inherit;font-weight:500;cursor:pointer}
.ghost{background:#141414;color:#EDEDED}.ok{color:#34D399}.err{color:#F87171}.note{font-size:13px;color:#9A9A9A}</style></head>
<body><main><h1>${s("Conectar Discord", "Connect Discord")}</h1>
${o.message ? `<p class="ok">${esc(o.message)}</p>` : ""}${o.error ? `<p class="err">${esc(o.error)}</p>` : ""}
${steps}
<p class="note">${s("Solo lee el canal de voz en el que estás. El acceso y el secret se guardan solo en este PC.", "It only reads the voice channel you are in. Access and the secret stay on this PC.")}</p>
</main></body></html>`;
}
