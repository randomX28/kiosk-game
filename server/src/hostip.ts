import { networkInterfaces, type NetworkInterfaceInfo } from 'node:os';

/**
 * Gateway addresses of the usual hotspots. If the laptop has one of these,
 * phones on that hotspot can reach it there.
 */
export const KNOWN_HOTSPOT_IPS: Record<string, string> = {
  '192.168.12.1': 'Linux hotspot (linux-wifi-hotspot / create_ap)',
  '192.168.137.1': 'Windows Mobile Hotspot',
};

/** Virtual adapters that phones can never reach (Docker, WSL, VMs, VPNs). */
const VIRTUAL =
  /docker|veth|^br-|vethernet|wsl|virtualbox|vboxnet|vmware|vmnet|hyper-v|tailscale|zerotier|^zt|^tun|^tap|^utun|loopback/i;

const isPrivate = (ip: string) =>
  ip.startsWith('10.') || ip.startsWith('192.168.') || /^172\.(1[6-9]|2\d|3[01])\./.test(ip);

export interface HostIpChoice {
  ip: string;
  /** Adapter name, e.g. "ap0" or "Wi-Fi" */
  iface: string | null;
  reason: string;
}

/**
 * Pick the address phones should use to reach this machine, for the join QR
 * code. Works on Linux, Windows and macOS adapter names.
 *
 * Order: a known hotspot gateway → a private LAN address on a real adapter →
 * any external IPv4 → localhost.
 */
export function pickHostIp(
  ifaces: NodeJS.Dict<NetworkInterfaceInfo[]> = networkInterfaces(),
): HostIpChoice {
  const candidates: { ip: string; iface: string }[] = [];
  for (const [iface, addrs] of Object.entries(ifaces)) {
    for (const a of addrs ?? []) {
      // Node reports family as 'IPv4' (or the number 4 on some older versions)
      const v4 = a.family === 'IPv4' || (a.family as unknown) === 4;
      if (v4 && !a.internal) candidates.push({ ip: a.address, iface });
    }
  }

  const hotspot = candidates.find((c) => c.ip in KNOWN_HOTSPOT_IPS);
  if (hotspot) return { ...hotspot, reason: KNOWN_HOTSPOT_IPS[hotspot.ip]! };

  const real = candidates.filter((c) => !VIRTUAL.test(c.iface));
  const lan = real.find((c) => isPrivate(c.ip));
  if (lan) return { ...lan, reason: 'private network address' };

  const any = real[0] ?? candidates[0];
  if (any) return { ...any, reason: 'first network address found' };

  return { ip: 'localhost', iface: null, reason: 'no network found (phones cannot join)' };
}
