import type { NetworkInterfaceInfo } from 'node:os';
import { describe, expect, it } from 'vitest';
import { pickHostIp } from './hostip';

const v4 = (address: string, internal = false) =>
  ({
    address,
    family: 'IPv4',
    internal,
    netmask: '255.255.255.0',
    mac: '',
    cidr: null,
  }) as unknown as NetworkInterfaceInfo;
const v6 = (address: string) =>
  ({
    address,
    family: 'IPv6',
    internal: false,
    netmask: '',
    mac: '',
    cidr: null,
    scopeid: 0,
  }) as unknown as NetworkInterfaceInfo;

describe('pickHostIp', () => {
  it('prefers the Linux hotspot gateway over campus Wi-Fi', () => {
    const r = pickHostIp({
      lo: [v4('127.0.0.1', true)],
      wlo1: [v4('172.23.181.144'), v6('fe80::1')],
      ap0: [v4('192.168.12.1')],
    });
    expect(r).toMatchObject({ ip: '192.168.12.1', iface: 'ap0' });
  });

  it('prefers the Windows Mobile Hotspot gateway', () => {
    const r = pickHostIp({
      'Loopback Pseudo-Interface 1': [v4('127.0.0.1', true)],
      'Wi-Fi': [v4('10.0.0.25')],
      'vEthernet (WSL)': [v4('172.20.112.1')],
      'Local Area Connection* 10': [v4('192.168.137.1')],
    });
    expect(r).toMatchObject({ ip: '192.168.137.1', reason: 'Windows Mobile Hotspot' });
  });

  it('on a router, uses the LAN address and skips Docker/WSL/VM adapters', () => {
    const r = pickHostIp({
      docker0: [v4('172.17.0.1')],
      'vEthernet (WSL)': [v4('172.20.112.1')],
      'VirtualBox Host-Only Network': [v4('192.168.56.1')],
      Ethernet: [v4('192.168.8.10')],
    });
    expect(r).toMatchObject({ ip: '192.168.8.10', iface: 'Ethernet' });
  });

  it('falls back to localhost with no network', () => {
    expect(pickHostIp({ lo: [v4('127.0.0.1', true)] })).toMatchObject({
      ip: 'localhost',
      iface: null,
    });
  });
});
