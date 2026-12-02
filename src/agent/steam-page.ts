import type { Steam } from "./steam";

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The PC-only page for the Steam Web API key, which the friends list needs. Downloads work without it. */
export function steamPage(o: { steam: Steam; spanish: boolean; message?: string; error?: string }): string {
  const s = (es: string, en: string) => (o.spanish ? es : en);
  const { steam } = o;
  const body = !steam.installed()
    ? `<p class="err">${s("No encuentro Steam en este PC.", "Steam is not installed on this PC.")}</p>`
    : steam.hasKey()
      ? `<p class="ok">${s("Clave guardada. Tus amigos conectados ya salen en el panel.", "Key saved. Your online friends now show on the panel.")}</p>
<form method="post" action="/steam/forget"><button class="ghost">${s("Borrar la clave", "Remove the key")}</button></form>`
      : `<ol>
<li>${s("Abre", "Open")} <a href="https://steamcommunity.com/dev/apikey" target="_blank" rel="noreferrer">steamcommunity.com/dev/apikey</a> ${s("con tu cuenta. En <b>Domain</b> pon <code>localhost</code> y acepta.", "with your account. Under <b>Domain</b> put <code>localhost</code> and accept.")}</li>
<li>${s("Copia la <b>Key</b> y pégala aquí.", "Copy the <b>Key</b> and paste it here.")}</li>
<li>${s("Tu lista de amigos debe estar visible: en tu perfil, Editar perfil → Privacidad → Lista de amigos.", "Your friends list must be visible: on your profile, Edit Profile → Privacy → Friends List.")}</li>
</ol>
<form method="post" action="/steam/key"><label>Web API Key<input name="key" required pattern="[0-9A-Fa-f]{32}" autocomplete="off" spellcheck="false"></label><button>${s("Guardar", "Save")}</button></form>`;
  return `<!doctype html><html lang="${o.spanish ? "es" : "en"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>oldeck · Steam</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#000;color:#EDEDED;font:16px/1.5 system-ui,sans-serif}
main{max-width:560px;padding:32px}h1{font-size:24px;font-weight:600;margin:0 0 16px}a{color:#22D3EE}code{padding:2px 6px;border-radius:6px;background:#141414;user-select:all}
li{margin-bottom:12px;color:#BDBDBD}form{display:flex;gap:8px;align-items:end;margin:16px 0}label{flex:1;display:grid;gap:6px;font-size:13px;color:#9A9A9A}
input{min-height:44px;padding:0 12px;border:1px solid #2a2a2a;border-radius:10px;background:#141414;color:#EDEDED;font:inherit}
button{min-height:44px;padding:0 16px;border:0;border-radius:10px;background:#22D3EE;color:#000;font:inherit;font-weight:500;cursor:pointer}
.ghost{background:#141414;color:#EDEDED}.ok{color:#34D399}.err{color:#F87171}.note{font-size:13px;color:#9A9A9A}</style></head>
<body><main><h1>${s("Amigos de Steam", "Steam friends")}</h1>
${steam.account() ? `<p class="note">${s("Cuenta de este PC:", "Account on this PC:")} <b>${esc(steam.account())}</b></p>` : ""}
${o.message ? `<p class="ok">${esc(o.message)}</p>` : ""}${o.error ? `<p class="err">${esc(o.error)}</p>` : ""}
${body}
<p class="note">${s("Las descargas no necesitan clave. La clave se guarda solo en este PC.", "Downloads need no key. The key stays on this PC.")}</p>
</main></body></html>`;
}
