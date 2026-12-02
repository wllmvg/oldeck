import { hostname, networkInterfaces } from "node:os";

export const isLoopback = (ip: string | undefined) => ip === "127.0.0.1" || ip === "::1" || ip === "::ffff:127.0.0.1";

export function lanAddresses(): string[] {
  return Object.values(networkInterfaces())
    .flat()
    // 169.254.x.x is an unconfigured adapter (Wi‑Fi Direct, a disconnected cable): no phone can reach it
    .filter((a) => a && a.family === "IPv4" && !a.internal && !a.address.startsWith("169.254."))
    .map((a) => a!.address);
}

/** Names that really are this machine. Read on every request because DHCP can change the LAN address. */
export function allowedHosts(): Set<string> {
  const h = hostname().toLowerCase();
  return new Set(["localhost", "127.0.0.1", "[::1]", h, `${h}.local`, ...lanAddresses()]);
}

/** Any other Host name is a web page trying to reach us through DNS rebinding. */
export function hostAllowed(host: string | null, allowed = allowedHosts()): boolean {
  const m = /^(\[[0-9a-f:]+\]|[^:\s]+)(?::\d{1,5})?$/i.exec(host?.trim() ?? "");
  return !!m && allowed.has(m[1]!.toLowerCase());
}
