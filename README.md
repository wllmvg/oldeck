# oldeck

Panel de control para tu PC con Windows desde el navegador de cualquier teléfono.

## Uso

Requiere [Bun](https://bun.sh) 1.4+.

```sh
bun install
bun run start          # compila el panel y arranca el agente
```

La consola muestra la dirección para el teléfono, un PIN y un código QR. El código QR también está en `http://localhost:7420/pair`, en el PC. El teléfono debe estar en el mismo Wi‑Fi.

- Arrancar con Windows: `bun run autostart:on` (desactivar: `bun run autostart:off`).
- Desarrollo: `bun run dev:agent` y `bun run dev:web` en dos terminales; abre `http://localhost:5173`.
- Tests: `bun test` y `bun run typecheck`.

## Editar el panel

- **En el PC:** abre `http://localhost:7420/edit`. Arrastra teclas y widgets para moverlos, la esquina inferior derecha cambia el tamaño, y una celda vacía añade una tecla. A la derecha se editan nombre, icono, color y acción; a la izquierda, las páginas, el tamaño de la grilla y la vista previa por tamaño de pantalla. Con el teclado: flechas para mover y Shift + flechas para cambiar el tamaño. Solo se abre desde el propio PC.
- **En el teléfono:** toca **Editar** arriba a la derecha. Arrastra para mover, toca una tecla para editarla o una celda vacía para añadir una, y pulsa **Guardar**.

Los cambios se validan en el PC antes de guardarse en `layout.json` y llegan al instante a todos los teléfonos. También puedes seguir editando `layout.json` a mano.

## Contexto y seguridad

El botón de engranaje del panel abre los ajustes:

- **Cambiar de página según la app del PC.** Cada página puede tener una lista de apps en el editor del PC (nombre del proceso, como `code`, `chrome` o `spotify`). Cuando una de ellas pasa al frente, el panel salta a esa página.
- **Bloquear Windows si el teléfono se desconecta**, después de 15 s, 30 s, 1 min o 5 min. Viene apagado. El panel abierto en el navegador del PC no cuenta.

El widget **On Air** muestra qué apps usan el micrófono, con los mismos datos que el indicador de Windows. Su botón silencia Discord con el atajo de Discord (`ctrl+shift+m`): trae su ventana al frente un instante y devuelve el foco. Tocarlo otra vez quita el silencio.

## Claude Code

El widget **Claude Code** lee las transcripciones de `~/.claude/projects` en este PC:

- las sesiones recientes y, al abrir una, su conversación en vivo;
- los tokens de la ventana de 5 horas actual, con la hora en que reinicia, y los de los últimos 7 días. Es un estimado: Claude no publica el límite exacto, así que no hay porcentaje.

Para responder desde el teléfono los permisos (Permitir / Denegar) y las preguntas de opción múltiple, activa el hook una vez:

```powershell
bun run claude-hooks:on
```

Agrega un hook `PermissionRequest` a `~/.claude/settings.json` y guarda antes una copia en `settings.json.oldeck-backup`. Desde entonces, cada pedido de permiso aparece en el teléfono durante 90 segundos. Si nadie responde, si tocas **Responder en el PC** o si el agente no está corriendo, Claude Code pregunta en el PC como siempre. Para quitarlo: `bun run claude-hooks:off`.

## Si el teléfono no conecta

| Síntoma | Causa y solución |
|---|---|
| "localhost rechazó la conexión" en el teléfono | En el teléfono, `localhost` es el propio teléfono. Usa la dirección con IP que muestra la consola (por ejemplo `http://192.168.1.20:7420`) o escanea el QR. La página `http://localhost:7420/pair` solo se abre en el PC. |
| La página no carga o tarda y falla | El firewall de Windows bloquea el puerto. Revisa el tipo de red en Configuración → Red e Internet → Wi‑Fi → *tu red* → Tipo de perfil de red: en casa debe ser **Privada**. Luego permite a `bun` en redes privadas con la regla de abajo. |
| Funcionaba y dejó de funcionar tras cambiar la red a Privada | Cuando Windows preguntó la primera vez, `bun.exe` solo se permitió en redes **Públicas**. Crea la regla de abajo para redes privadas. |
| El QR apunta a una IP `169.254.x.x` | Es un adaptador sin configurar. El agente ya las ignora; si aun así pasa, conecta el PC al Wi‑Fi antes de arrancar oldeck. |
| "Ese PIN no es correcto" | El PIN cambia después de cada emparejado y tras 10 intentos fallidos. Mira el actual en `http://localhost:7420/pair`, en el PC. |

Regla de firewall (PowerShell **como administrador**; ajusta la ruta si `bun` está en otro sitio, la ves con `(Get-Command bun).Source`):

```powershell
New-NetFirewallRule -DisplayName "oldeck" -Direction Inbound -Program "$env:APPDATA\npm\node_modules\bun\bin\bun.exe" -Protocol TCP -LocalPort 7420 -Action Allow -Profile Private
```

Solo abre el puerto 7420 para `bun` y solo en redes privadas.

## Configuración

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

- `icon`: cualquier nombre de [Tabler Icons](https://tabler.io/icons).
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
| `weather` | Clima actual de tu ciudad y comparación con la temperatura del PC. |
| `speedtest` | Test de velocidad de internet bajo demanda (unos 25 MB de bajada y 10 MB de subida contra Cloudflare). |

### Clima y temperaturas

- La ciudad del clima va en `settings.json`: `"weather": { "name": "Sogamoso", "lat": 5.7143, "lon": -72.9339 }`. Los datos vienen de [Open-Meteo](https://open-meteo.com) cada 10 minutos.
- La temperatura de la GPU NVIDIA se lee con `nvidia-smi`, sin permisos especiales.
- La de la CPU solo la entrega Windows a programas con permisos de administrador. Para verla, instala [LibreHardwareMonitor](https://github.com/LibreHardwareMonitor/LibreHardwareMonitor), ábrelo como administrador y activa *Options → Remote Web Server → Run* (puerto 8085). oldeck la lee de ahí; si no está abierto, el panel muestra el resto sin ella.

### Límites conocidos

- Las teclas y el texto no llegan a ventanas abiertas **como administrador** (por ejemplo, el Administrador de tareas) mientras oldeck corra sin permisos de administrador. Es una protección de Windows.
- **Clip 30 s** pulsa `win+alt+g`: activa antes en Xbox Game Bar la grabación en segundo plano (Configuración → Juegos → Capturas).
- `nowplaying` muestra apps que se integran con los controles multimedia de Windows (Spotify, navegadores, la mayoría de reproductores).
- Para recibir el diseño por defecto nuevo tras actualizar oldeck, renombra o borra `layout.json`; se vuelve a crear al arrancar.

Si `layout.json` tiene un error, la consola lo explica y el panel muestra el diseño por defecto sin tocar tu archivo.
