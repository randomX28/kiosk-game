import QRCode from 'qrcode';
import type { ServerInfo } from '@kiosk/shared';
import { config } from './config';

/** Escape special characters for the Wi-Fi QR format. */
const wifiEscape = (s: string) => s.replace(/([\\;,:"])/g, '\\$1');

export function joinUrl(token: string) {
  return `http://${config.HOST_IP}:${config.PORT}/play?t=${token}`;
}

/** Join URL + both lobby QR codes (plan §6.3). */
export async function buildInfo(token: string): Promise<ServerInfo> {
  const url = joinUrl(token);
  const wifi = config.WIFI_PASSWORD
    ? `WIFI:T:WPA;S:${wifiEscape(config.WIFI_SSID)};P:${wifiEscape(config.WIFI_PASSWORD)};;`
    : `WIFI:T:nopass;S:${wifiEscape(config.WIFI_SSID)};;`;
  const opts = { margin: 1, width: 600, errorCorrectionLevel: 'M' as const };
  const [joinQr, wifiQr] = await Promise.all([
    QRCode.toDataURL(url, opts),
    QRCode.toDataURL(wifi, opts),
  ]);
  return { joinUrl: url, wifiSsid: config.WIFI_SSID, joinQr, wifiQr };
}
