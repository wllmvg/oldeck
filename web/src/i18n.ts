const es = {
  home: "Inicio",
  back: "Atrás",
  pages: "Páginas",
  goTo: "Ir a",
  connected: "Conectado",
  offline: "Sin conexión con el PC. Reintentando…",
  pairTitle: "Conecta este teléfono",
  pairHelp: "Escribe el PIN de 6 dígitos que muestra tu PC. Si no lo ves, abre http://localhost:7420/pair en el PC.",
  pin: "PIN",
  connect: "Conectar",
  connecting: "Conectando…",
  pinFormat: "El PIN tiene 6 dígitos.",
  badPin: "Ese PIN no es correcto. Revisa el que muestra tu PC; cambia después de cada conexión.",
  netError: "No se pudo llegar al PC. Revisa que estés en el mismo Wi‑Fi.",
  noAction: "Esta tecla todavía no tiene acción.",
  failed: "No se pudo ejecutar",
  timeout: "El PC no respondió a tiempo.",
  rotate: "Gira el teléfono para ver el panel completo.",
  loading: "Cargando…",
};
export type Strings = typeof es;

const en: Strings = {
  home: "Home",
  back: "Back",
  pages: "Pages",
  goTo: "Go to",
  connected: "Connected",
  offline: "Lost connection to the PC. Retrying…",
  pairTitle: "Pair this phone",
  pairHelp: "Type the 6-digit PIN your PC shows. If you can't see it, open http://localhost:7420/pair on the PC.",
  pin: "PIN",
  connect: "Connect",
  connecting: "Connecting…",
  pinFormat: "The PIN has 6 digits.",
  badPin: "That PIN isn't right. Check the one on your PC; it changes after every pairing.",
  netError: "Couldn't reach the PC. Check you're on the same Wi‑Fi.",
  noAction: "This key has no action yet.",
  failed: "Couldn't run",
  timeout: "The PC didn't answer in time.",
  rotate: "Turn the phone sideways to see the whole panel.",
  loading: "Loading…",
};

export function strings(lang: string | undefined): { t: Strings; locale: string } {
  const spanish = lang === "es" || ((!lang || lang === "auto") && navigator.language.toLowerCase().startsWith("es"));
  return spanish ? { t: es, locale: "es" } : { t: en, locale: "en" };
}
