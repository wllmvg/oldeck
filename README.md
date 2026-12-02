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

## Si el teléfono no conecta

| Síntoma | Causa y solución |
|---|---|
| "localhost rechazó la conexión" en el teléfono | En el teléfono, `localhost` es el propio teléfono. Usa la dirección con IP que muestra la consola (por ejemplo `http://192.168.20.55:7420`) o escanea el QR. La página `http://localhost:7420/pair` solo se abre en el PC. |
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

Widgets (`"kind": "widget"`, con `w` y `h` para el tamaño): `clock`, `nowplaying` (lo que suena en el PC, con carátula y controles) y `mixer` (volumen general y por app). Tócalos para abrir su vista completa.

### Límites conocidos

- Las teclas y el texto no llegan a ventanas abiertas **como administrador** (por ejemplo, el Administrador de tareas) mientras oldeck corra sin permisos de administrador. Es una protección de Windows.
- **Clip 30 s** pulsa `win+alt+g`: activa antes en Xbox Game Bar la grabación en segundo plano (Configuración → Juegos → Capturas).
- `nowplaying` muestra apps que se integran con los controles multimedia de Windows (Spotify, navegadores, la mayoría de reproductores).
- Para recibir el diseño por defecto nuevo tras actualizar oldeck, renombra o borra `layout.json`; se vuelve a crear al arrancar.

Si `layout.json` tiene un error, la consola lo explica y el panel muestra el diseño por defecto sin tocar tu archivo.
