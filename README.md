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
- `target`: app, archivo, URL o URI (`notepad`, `https://…`, `ms-settings:`).

Si `layout.json` tiene un error, la consola lo explica y el panel muestra el diseño por defecto sin tocar tu archivo.
