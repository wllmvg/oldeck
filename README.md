<div align="center">

<img src="docs/media/icon.svg" width="112" height="112" alt="Icono de Oldeck">

<h1>Oldeck</h1>

**Tu teléfono viejo, convertido en el panel de control de tu PC con Windows.**

[![versión 0.1](https://img.shields.io/badge/versión-0.1-22d3ee?style=flat-square)](package.json)
[![Licencia MIT](https://img.shields.io/badge/licencia-MIT-6c5ce7?style=flat-square)](LICENSE)
[![Windows 10 y 11](https://img.shields.io/badge/Windows-10%20%7C%2011-0b8ba1?style=flat-square)](#instalación)
[![Bun 1.4+](https://img.shields.io/badge/Bun-1.4%2B-f5a742?style=flat-square)](https://bun.sh)
[![100 % local](https://img.shields.io/badge/100%25-local-2f8a5c?style=flat-square)](#tuyo-y-local)

**[Página web](https://wllmvg.github.io/oldeck/)** · **[Instalar](#instalación)** · **[Funciones](#funciones)** · **[Claude Code](#claude-code)** · **[Problemas](#si-el-teléfono-no-conecta)**

<img src="docs/media/tour.gif" alt="El panel de Oldeck en un teléfono: Inicio con anillos de RAM y CPU, la página Monitor, la hoja de Sistema, la partida de League of Legends y el mezclador de volumen" width="844">

</div>

Convierte un teléfono o tablet viejo en un panel de control para tu PC: atajos, música, el estado del PC, Claude Code y tu partida de League of Legends, a un toque y sin cambiar de ventana. **Funciona en el navegador del teléfono, así que sirve cualquier Android, iPhone o iPad.** Oldeck es un programa pequeño que corre en tu PC y sirve el panel por tu Wi‑Fi: sin app en el teléfono, sin cuenta y sin nube.

> **Estado:** versión temprana (0.x). Funciona en Windows 10 y 11; no hay instalador firmado, se arranca con [Bun](https://bun.sh) desde el código (ver [Instalación](#instalación)).

---

## Funciones

<table>
  <tr>
    <td width="50%"><img src="docs/media/phone-home.png" alt="Página de inicio con reloj, lo que suena, teclas y anillos de RAM, CPU y disco"></td>
    <td width="50%"><img src="docs/media/phone-monitor.png" alt="Página Monitor con CPU, RAM, GPU, clima, velocidad y ping"></td>
  </tr>
  <tr>
    <td><b>Teclas y widgets en vivo.</b> Abre apps, lanza atajos, escribe texto o encadena macros. Los widgets muestran datos de un vistazo: en 1×1, la RAM o la CPU son un anillo que se llena.</td>
    <td><b>El estado del PC, siempre a la vista.</b> CPU, RAM, GPU, red y temperaturas en vivo; espacio en disco, latencia de internet y un test de velocidad cuando lo pidas.</td>
  </tr>
  <tr>
    <td><img src="docs/media/phone-lol.png" alt="Partida de League of Legends en curso con alertas, rival de línea y control de Flash"></td>
    <td><img src="docs/media/phone-alert.png" alt="Alerta emergente: la jungla rival está muerta"></td>
  </tr>
  <tr>
    <td><b>Tu partida de League of Legends.</b> En selección, builds y enfrentamientos; en partida, tu rival de línea, el oro y los niveles que le llevas, y quién usó Flash.</td>
    <td><b>Alertas que llaman tu atención.</b> Dragón, barón y muertes rivales aparecen como ventana emergente, para que las veas sin despegar los ojos del juego.</td>
  </tr>
  <tr>
    <td><img src="docs/media/sheet-system.png" alt="Vista completa de Sistema"></td>
    <td><img src="docs/media/sheet-mixer.png" alt="Mezclador de volumen por app"></td>
  </tr>
  <tr>
    <td><b>Cada widget se abre en grande.</b> Toca uno para ver todo su detalle, con el color de su categoría.</td>
    <td><b>Volumen por app.</b> Sube, baja o silencia cada programa por separado, sin abrir el mezclador de Windows.</td>
  </tr>
</table>

Y además:

- **Claude Code:** responde permisos y preguntas desde el teléfono, y mira tus sesiones y los tokens de la ventana de 5 horas.
- **El panel sigue a la app que tienes al frente:** abres VS Code y aparecen tus atajos de código; abres League of Legends y aparece la partida.
- **Música:** lo que suena, con carátula y controles; Spotify con letras y listas.
- **Discord, Steam y On Air:** llamadas, amigos y descargas, y qué apps usan tu micrófono.
- **Clima** de tu ciudad comparado con la temperatura del PC.
- **Bloqueo automático** de Windows si te alejas con el teléfono.

## Personaliza tu panel

<img src="docs/media/pc-studio.png" alt="Centro del panel en el PC: el teléfono como lienzo editable, con la biblioteca de teclas y widgets debajo" width="100%">

En el PC, Oldeck abre un **centro del panel** donde el teléfono es el lienzo: arrastra teclas y widgets desde la biblioteca, cambia iconos y colores, añade páginas desde plantillas (Gamer, Música, Trabajo, Stream) y revisa tus conexiones. También puedes editar desde el propio teléfono con **Editar**.

## Ligero de verdad

Medido en un PC con Windows 11 y el panel abierto en el teléfono:

| | |
|---|---|
| **~180 MB de RAM** | El agente y el ayudante de Windows juntos. Menos que una pestaña de Chrome. |
| **~2 % de CPU** | De un solo núcleo, con los datos en vivo actualizándose. |
| **0 MB de datos móviles** | El teléfono habla con el PC por tu Wi‑Fi, sin pasar por internet. |
| **< 2 MB de descarga** | Es todo lo que el teléfono baja del PC, una sola vez. |

Solo sale a internet lo que una función necesita: el clima, el ping, el icono de las webs que abren tus teclas y de tus sitios más visitados (una vez; se guarda en la carpeta `icons` de los datos) y, si los conectas, Spotify, Discord y las estadísticas de League of Legends. El test de velocidad gasta datos solo cuando lo pides.

## Tuyo y local

- **Sin nube ni cuentas.** Todo corre en tu PC.
- **Emparejado con PIN.** Solo los teléfonos que emparejas pueden usar el panel; la edición completa solo se abre en el propio PC.
- **Solo tu Wi‑Fi.** El teléfono habla con el PC por la red de tu casa.

## Instalación

Necesitas Windows 10 u 11 y unos cinco minutos. Los comandos van en PowerShell.

**1. Instala [Bun](https://bun.sh)** (1.4 o más nuevo):

```powershell
powershell -c "irm bun.sh/install.ps1 | iex"
```

**2. Descarga Oldeck:**

```powershell
git clone https://github.com/wllmvg/oldeck; cd oldeck
```

**3. Instala y arranca:**

```powershell
bun install; bun run start
```

**4. Conecta el teléfono.** La consola muestra la dirección, un PIN y un código QR (también en `http://localhost:7420/pair`, en el PC). Escanéalo con el teléfono en el mismo Wi‑Fi.

**5. Que arranque con Windows** (opcional):

```powershell
bun run autostart:on
```

Para quitarlo: `bun run autostart:off`.

Mientras corre, Oldeck deja su icono en el área de notificación (iconos ocultos): al pasar el ratón muestra la dirección; un clic abre la página del QR y el clic derecho tiene el editor y "Cerrar Oldeck".

<details>
<summary><b>Desarrollo</b></summary>

- `bun run dev:agent` y `bun run dev:web` en dos terminales; abre `http://localhost:5173`.
- Tests: `bun test` y `bun run typecheck`.

</details>

## Editar el panel

- **En el PC:** abre `http://localhost:7420/` en el propio PC. Arrastra teclas y widgets para moverlos; la esquina inferior derecha cambia el tamaño, y una celda vacía añade una tecla. Con el teclado: flechas para mover y Shift + flechas para cambiar el tamaño. El editor completo está en `http://localhost:7420/edit`.
- **En el teléfono:** toca **Editar** arriba a la derecha. Arrastra para mover, toca una tecla para editarla o una celda vacía para añadir una, y pulsa **Guardar**.

Los cambios se validan en el PC antes de guardarse en `layout.json` y llegan al instante a todos los teléfonos.

El botón de engranaje del panel abre los ajustes:

- **Cambiar de página según la app del PC.** Cada página puede tener una lista de apps (nombre del proceso, como `code`, `chrome` o `spotify`). Cuando una de ellas pasa al frente, el panel salta a esa página. El pin de abajo la deja fija.
- **Bloquear Windows si el teléfono se desconecta**, después de 15 s, 30 s, 1 min o 5 min. Viene apagado. El panel abierto en el navegador del PC no cuenta.

El widget **On Air** muestra qué apps usan el micrófono, con los mismos datos que el indicador de Windows. Su botón silencia Discord con su atajo (`ctrl+shift+m`).

## Claude Code

El widget **Claude Code** lee las transcripciones de `~/.claude/projects` en este PC:

- las sesiones recientes y, al abrir una, su conversación en vivo;
- los tokens de la ventana de 5 horas actual, con la hora en que reinicia, y los de los últimos 7 días. Es un estimado: Claude no publica el límite exacto.

Para responder desde el teléfono los permisos (Permitir / Denegar) y las preguntas de opción múltiple, activa el hook una vez:

```powershell
bun run claude-hooks:on
```

Agrega un hook `PermissionRequest` a `~/.claude/settings.json` y guarda antes una copia en `settings.json.oldeck-backup`. Cada pedido aparece en el teléfono durante 90 segundos; si nadie responde, si tocas **Responder en el PC** o si el agente no está corriendo, Claude Code pregunta en el PC como siempre. Si respondes en el PC, el pedido se quita del teléfono en unos segundos: oldeck ve la respuesta en el transcript de la sesión. Para quitarlo: `bun run claude-hooks:off`.

El mismo comando agrega un hook `Stop`. Con él, Oldeck sabe cuándo Claude Code termina de responder: si no tienes Claude al frente en el PC (`claude` o `windowsterminal`), el teléfono muestra el aviso "Claude terminó" encima de la página abierta.

## Respuestas de Alexa en el panel

Si tienes una skill de Alexa propia, lo que responde puede aparecer también en el teléfono, encima de la página abierta. La ventana se queda mientras Alexa espera tu siguiente orden y se quita cuando deja de escuchar; una respuesta final dura más o menos lo que Alexa tarda en decirla. Prepáralo una vez:

```powershell
bun run voice:setup
```

Crea `voice.json` en la carpeta de datos con un tema privado de [ntfy.sh](https://ntfy.sh) y una clave, y los muestra en tu terminal. La skill cifra cada respuesta, y un aviso cuando Alexa deja de escuchar, con esa clave (AES-256-GCM) y la publica en ese tema; el agente la escucha, la descifra y la pasa al teléfono. ntfy solo ve datos cifrados y en el PC no se abre ningún puerto. Los mensajes de más de un minuto se descartan. Reinicia Oldeck después de crear el archivo. El formato del mensaje está en `src/agent/voice.ts`.

La skill también puede mandarle al PC una búsqueda en internet: la pregunta, la respuesta, el resumen y las fuentes. Oldeck la guarda como una página en `alexa` dentro de la carpeta de datos y la abre en el navegador predeterminado. La página no lleva scripts, todo el texto va escapado y solo enlaza direcciones `http` y `https`. ntfy guarda los mensajes 12 horas: si Oldeck estaba apagado, al iniciar lee lo que llegó desde el último mensaje que procesó (lo anota en `voice-seen.json`) y abre las búsquedas que tengan menos de 12 horas.

También puede apagar, suspender o hibernar el PC (la skill pregunta antes). Apagar espera un minuto con una ventana de aviso encima de todo (una notificación la escondería "No molestar"), para guardar lo abierto, y se cancela con su botón Cancelar o con otra orden de la skill; los programas con cambios sin guardar pueden pedir confirmación. Una orden solo cuenta en el momento: si llega con más de un minuto de retraso (por ejemplo, porque Oldeck estaba cerrado), se descarta. El código está en `src/agent/power.ts`.

Y puede pasar lo que suena en Spotify (por ejemplo, en un Echo) al teléfono o al PC, en el mismo segundo, con Spotify Connect. Hace falta Spotify conectado en Oldeck y, en el teléfono, la app de Spotify abierta o usada hace poco: si no, Spotify no lo muestra como dispositivo. Oldeck le responde a la skill por el mismo tema, cifrado, para que Alexa diga si funcionó.

La skill también puede usar Oldeck como un teléfono más. Antes de responder pide lo que Oldeck ve (volumen, lo que suena, sistema, Discord, LoL, Steam, red, Claude Code, ajustes y todos los botones del panel), así que puedes preguntarle "¿cuánta RAM estoy usando?" o "¿quién está en el canal?". También manda las mismas órdenes que el teléfono, como pulsar un botón, multimedia, volumen, Spotify, test de velocidad, silenciar la llamada o cambiar el tema, y hace las mismas consultas de solo lectura (playlists y letras de Spotify, builds de LoL). También abre carpetas (Descargas, Documentos, Escritorio, Imágenes, Música, Videos) y lleva el panel del teléfono a una página por su nombre, fijándola si se lo pides ("en el Oldeck abre la página de Spotify y fíjala"). En un portátil también cambia el brillo de la pantalla ("sube el brillo", "pon el brillo al 70"); un monitor externo no deja cambiarlo así, y Alexa te lo dice. Con Discord conectado en Oldeck, "conéctame a Blitz" te mete en un canal de voz de ese servidor (el que tenga más gente); el nombre se busca sin importar mayúsculas ni tildes. "Desconéctame del Discord" te saca del canal. También pasa la imagen entre la pantalla del PC y el TV ("pasa la imagen al TV", "devuélvela al PC"), o la extiende o duplica en las dos, como Win+P. Si le pides que te muestre algo en el panel, como la letra o una build, lo deja en la ventana de Alexa para leerlo con calma: hasta unos 2.000 caracteres, dos minutos o hasta que la toques. Vaciar la papelera y responder a Claude Code piden confirmación primero. Todo va por el mismo tema cifrado: la respuesta de Oldeck viaja comprimida y en partes de menos de 4 KB. ntfy.sh limita cuántos mensajes manda cada IP al día, y cada pregunta gasta uno o dos.

## Si el teléfono no conecta

| Síntoma | Causa y solución |
|---|---|
| "localhost rechazó la conexión" en el teléfono | En el teléfono, `localhost` es el propio teléfono. Usa la dirección con IP que muestra la consola (por ejemplo `http://192.168.1.20:7420`) o escanea el QR. |
| La página no carga o tarda y falla | El firewall de Windows bloquea el puerto. En Configuración → Red e Internet → Wi‑Fi → *tu red*, el tipo de perfil debe ser **Privada**. Luego permite a `bun` en redes privadas con la regla de abajo. |
| Funcionaba y dejó de funcionar tras cambiar la red a Privada | Cuando Windows preguntó la primera vez, `bun.exe` solo se permitió en redes **Públicas**. Crea la regla de abajo. |
| El QR apunta a una IP `169.254.x.x` | Es un adaptador sin configurar. Conecta el PC al Wi‑Fi antes de arrancar Oldeck. |
| "Ese PIN no es correcto" | El PIN cambia después de cada emparejado y tras 10 intentos fallidos. Mira el actual en `http://localhost:7420/pair`, en el PC. |
| El PC cambió de IP (el router le dio otra) | Si el panel estaba abierto, a los 15 s sin conexión busca el mismo PC en tu red, salta a la dirección nueva y entra solo, con una llave que guardó al conectarse (sirve una vez y se renueva). Si abres la dirección vieja desde cero, la página no carga: escanea el QR otra vez. Para que no vuelva a pasar, reserva una IP fija para el PC en tu router (suele llamarse *Reserva DHCP*). |
| "Is port 7420 in use?" al arrancar | Otro programa usa el puerto 7420. Si es un Oldeck anterior (por ejemplo el oculto que abre el inicio de Windows), el nuevo lo cierra solo y ocupa su lugar; cualquier otro programa no se toca. Ciérralo tú o cambia `port` en `settings.json`. |
| El panel conecta pero no cargan las estadísticas (CPU, discos, ping) y la consola repite `Windows helper did not start` | El proceso de PowerShell que lee el sistema se quedó trabado, a veces cuando el PC va muy cargado. Oldeck lo cierra y abre uno nuevo solo: si no arranca en 20 s o deja de responder tres veces seguidas. Si aun así sigue igual, vuelve a arrancar Oldeck (`bun run start`, o "Cerrar Oldeck" en su icono y ábrelo otra vez): el nuevo cierra al anterior y arranca un ayudante nuevo. |

Regla de firewall (PowerShell **como administrador**; ajusta la ruta si `bun` está en otro sitio, la ves con `(Get-Command bun).Source`):

```powershell
New-NetFirewallRule -DisplayName "oldeck" -Direction Inbound -Program "$env:APPDATA\npm\node_modules\bun\bin\bun.exe" -Protocol TCP -LocalPort 7420 -Action Allow -Profile Private
```

Solo abre el puerto 7420 para `bun` y solo en redes privadas.

## Configuración

<details>
<summary><b>Archivos, teclas, acciones y widgets</b></summary>

Todo vive en `%APPDATA%\oldeck`:

| Archivo | Contenido |
|---|---|
| `layout.json` | Páginas, teclas y widgets. Se recarga en el teléfono al guardar. |
| `settings.json` | `{ "port": 7420, "lang": "auto" }` (`lang`: `auto`, `es` o `en`). |
| `devices.json` | Teléfonos emparejados (solo el hash de su token). Borra una entrada para desconectar un teléfono. |

Una tecla en `layout.json`:

```json
{ "id": "calc", "kind": "key", "col": 2, "row": 2, "label": "Calculadora", "icon": "calculator", "category": "system", "action": { "type": "open", "target": "calc" } }
```

- `icon`: cualquier nombre de [Tabler Icons](https://tabler.io/icons); si tiene versión rellena, la tecla la usa.
- `category`: `app`, `system`, `media`, `ai`, `home` o `game`.

Acciones (`action.type`):

| Tipo | Campos | Ejemplo |
|---|---|---|
| `open` | `target`: app, archivo, URL o URI | `{ "type": "open", "target": "ms-settings:" }` |
| `keys` | `keys`: combinación con `+` | `{ "type": "keys", "keys": "ctrl+shift+esc" }` |
| `text` | `text`: hasta 2000 caracteres (`\n` es Enter) | `{ "type": "text", "text": "Hola" }` |
| `media` | `command`: `playpause`, `next`, `prev`, `stop`, `mute`, `volumeup`, `volumedown` | `{ "type": "media", "command": "next" }` |
| `macro` | `steps`: hasta 30 acciones de las anteriores, más `{ "type": "delay", "ms": 500 }` (máx. 10000) | abre el Bloc de notas, espera y escribe |

Nombres de teclas: `ctrl`, `shift`, `alt`, `win`, `a`–`z`, `0`–`9`, `f1`–`f24`, `enter`, `esc`, `tab`, `space`, `backspace`, `delete`, `insert`, `home`, `end`, `pageup`, `pagedown`, `up`, `down`, `left`, `right`, `printscreen`, `capslock`, `menu`. Los signos de puntuación no tienen nombre: escríbelos con una acción `text`.

Widgets (`"kind": "widget"`, con `w` y `h` para el tamaño), que se tocan para abrir su vista completa:

| Widget | Muestra |
|---|---|
| `clock` | Hora y fecha. |
| `nowplaying` | Lo que suena en el PC, con carátula y controles. |
| `mixer` | Volumen general y por app. |
| `system` | CPU, RAM, GPU, red en vivo, tiempo encendido y temperaturas. |
| `cpu`, `ram`, `gpu`, `disk` | Un anillo con el porcentaje, pensado para 1×1. |
| `status` | Barra de estado a lo ancho de la página (8×1): hora, CPU, GPU con su temperatura, memoria de la GPU (VRAM), RAM y tus dos discos más llenos (y cuántos más hay). |
| `servers` | Servidores de desarrollo corriendo en el PC (Node, Bun, Python, Deno…): puerto, qué son (Vite, Next.js…) y de qué proyecto; abrirlos en el navegador, detenerlos (pide confirmar; solo los de la lista) o iniciar un script `dev`/`start` del proyecto abierto en VS Code en su propia ventana. |
| `tasks` | Typecheck, test y build del proyecto abierto en VS Code: un toque corre el script y el resultado queda en verde o rojo (tests pasados y fallidos, errores de TypeScript). |
| `git` | Rama, archivos sin commit, commits sin subir y cuándo fue el último commit del proyecto abierto en VS Code. Solo lee: no hace commits. |
| `branches` | Las ramas del proyecto dibujadas: de dónde salió cada una, cuál ya se unió y en cuál estás. |
| `storage` | Espacio libre en cada disco. |
| `network` | Latencia de internet y de tu router. |
| `weather` | Clima actual de tu ciudad y comparación con la temperatura del PC. |
| `speedtest` | Test de velocidad bajo demanda (unos 25 MB de bajada y 10 MB de subida contra Cloudflare). |
| `claude` | Sesiones y tokens de Claude Code, y los subagentes que lanzan (corriendo o terminados en las últimas 24 h) en una columna aparte cuando la tarjeta es ancha. |
| `spotify` | Spotify con letras y listas. |
| `discord` | Tu llamada de voz de Discord. |
| `soundboard` | Los sonidos de la barra de sonidos de tu Discord: un toque lo reproduce en la llamada en la que estás. La tarjeta muestra los del servidor de la llamada y los de Discord; al abrirla están todos, agrupados por servidor. |
| `browser` | Todas las pestañas abiertas en tu navegador, con el icono de su sitio, cuál suena y en qué ventana está: toca una para verla en el PC o ciérrala desde el teléfono. Arriba, atrás, recargar y nueva pestaña, enviados solo a su ventana. |
| `sites` | Los 8 sitios que más visitaste el último mes, con su icono, sacados del historial de Chrome, Edge, Brave o Vivaldi. El historial solo llega a tus teléfonos emparejados. |
| `steam` | Amigos y descargas de Steam. |
| `onair` | Qué apps usan el micrófono. |
| `lol` | Selección de campeón y partida en curso de League of Legends. En "Elegir" eliges tu rol y un rival (o tocas un enemigo en la selección) y ordena tus campeones más jugados de ese rol por su probabilidad estimada de ganar: el duelo contra ese campeón en OP.GG (ranked, parche actual) más cómo te va a ti con cada uno en esa línea en tus últimas 200 partidas (normales y ranked de la Grieta, del historial del cliente; si no hay, tu temporada ranked en OP.GG). Cada uno lleva la letra de su tier en esa línea según OP.GG (S+ a D, parche actual); tocar uno muestra tus estadísticas con él en esa línea. Funciona sin partida; con el cliente cerrado usa lo último que guardó. |

</details>

<details>
<summary><b>Clima y temperaturas</b></summary>

- La ciudad del clima va en `settings.json`: `"weather": { "name": "Bogotá", "lat": 4.711, "lon": -74.0721 }`. Los datos vienen de [Open-Meteo](https://open-meteo.com) cada 10 minutos.
- La temperatura de la GPU NVIDIA se lee con `nvidia-smi`, sin permisos especiales.
- La de la CPU solo la entrega Windows a programas con permisos de administrador. Para verla, instala [LibreHardwareMonitor](https://github.com/LibreHardwareMonitor/LibreHardwareMonitor), ábrelo como administrador y activa *Options → Remote Web Server → Run* (puerto 8085).

</details>

<details>
<summary><b>Límites conocidos</b></summary>

- Las teclas y el texto no llegan a ventanas abiertas **como administrador** (por ejemplo, el Administrador de tareas) mientras Oldeck corra sin permisos de administrador. Es una protección de Windows.
- **Clip 30 s** pulsa `win+alt+g`: activa antes en Xbox Game Bar la grabación en segundo plano (Configuración → Juegos → Capturas).
- `nowplaying` muestra apps que se integran con los controles multimedia de Windows (Spotify, navegadores, la mayoría de reproductores).
- Para recibir el diseño por defecto nuevo tras actualizar Oldeck, renombra o borra `layout.json`; se vuelve a crear al arrancar.
- Si `layout.json` tiene un error, la consola lo explica y el panel muestra el diseño por defecto sin tocar tu archivo.

</details>

---

<div align="center">

Código abierto bajo la [licencia MIT](LICENSE). Las capturas usan datos de ejemplo.

</div>
