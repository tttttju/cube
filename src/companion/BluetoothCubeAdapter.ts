import type { MoveToken } from '../core/CubeModel.ts';

export interface BluetoothStatus {
  supported: boolean;
  connected: boolean;
  deviceName?: string;
  message: string;
}

// Standard Giiker / Xiaomi Bluetooth Smart Cube decryption key table
const GIIKER_KEY = [
  176, 81, 104, 224, 86, 137, 237, 119, 38, 26, 193, 161, 210, 126, 150, 81, 93, 13, 236, 249, 89,
  235, 88, 24, 113, 81, 214, 131, 130, 199, 2, 169, 39, 165, 171, 41,
];

/**
 * WebBluetooth Smart Cube Adapter:
 * Connects physical Bluetooth smart cubes (Giiker / Xiaomi / GAN / MoYu GATT services)
 * directly to PRISM CUBE's input bus so turning a physical smart cube turns the 3D holographic cube live!
 */
export class BluetoothCubeAdapter {
  private device: BluetoothDevice | null = null;
  private initializedPacket = false;

  constructor(
    private onPhysicalMove: (token: MoveToken) => void,
    private onStatusChange: (status: BluetoothStatus) => void
  ) {}

  public isSupported(): boolean {
    return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
  }

  public async connect(): Promise<void> {
    if (!this.isSupported()) {
      this.onStatusChange({
        supported: false,
        connected: false,
        message: '当前浏览器环境未开启 WebBluetooth（建议使用 Chrome / Edge 桌面或安卓版连接蓝牙魔方）',
      });
      return;
    }

    try {
      this.onStatusChange({
        supported: true,
        connected: false,
        message: '正在扫描蓝牙智能魔方（请先转动一下真魔方唤醒蓝牙）...',
      });

      const navBt = (navigator as unknown as { bluetooth: Bluetooth }).bluetooth;
      const device = await navBt.requestDevice({
        filters: [
          { namePrefix: 'Gi' },
          { namePrefix: 'Mi Smart' },
          { namePrefix: 'GAN' },
          { namePrefix: 'MG' },
          { namePrefix: 'MHC' },
          { namePrefix: 'Cube' },
        ],
        optionalServices: [
          '0000aadb-0000-1000-8000-00805f9b34fb', // Giiker / Xiaomi
          '0000fff0-0000-1000-8000-00805f9b34fb', // GAN v1 / MoYu
          '6e400001-b5a3-f393-e0a9-e50e24dcca9e', // GAN v2 / UART
          '28be4a4a-cd67-11e9-a32f-2a2ae2dbcce4', // GAN i3 / i Carry
        ],
      });

      this.device = device;
      this.initializedPacket = false;

      device.addEventListener('gattserverdisconnected', () => {
        this.onStatusChange({
          supported: true,
          connected: false,
          deviceName: device.name,
          message: `蓝牙魔方 ${device.name || ''} 已断开连接`,
        });
      });

      const server = await device.gatt!.connect();

      // Attempt Giiker / Xiaomi characteristic binding first
      const services = await server.getPrimaryServices();
      let subscribed = false;

      for (const svc of services) {
        const chars = await svc.getCharacteristics();
        for (const ch of chars) {
          if (ch.properties.notify) {
            await ch.startNotifications();
            ch.addEventListener('characteristicvaluechanged', (ev: Event) => {
              const target = ev.target as BluetoothRemoteGATTCharacteristic;
              if (target.value) {
                this.handlePacket(svc.uuid, target.value);
              }
            });
            subscribed = true;
          }
        }
      }

      this.onStatusChange({
        supported: true,
        connected: subscribed,
        deviceName: device.name || '蓝牙智能魔方',
        message: subscribed
          ? `已连接【${device.name || '智能魔方'}】！现在拧动真魔方，3D 全息魔方将实时同步`
          : '已配对设备，但未发现可订阅的转动通知特征值',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.onStatusChange({
        supported: true,
        connected: false,
        message: msg.includes('cancelled') ? '已取消蓝牙魔方配对选择' : `蓝牙连接未完成：${msg}`,
      });
    }
  }

  public disconnect(): void {
    if (this.device?.gatt?.connected) {
      this.device.gatt.disconnect();
    }
    this.device = null;
  }

  private handlePacket(serviceUuid: string, view: DataView): void {
    const bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
    if (bytes.length < 16) return;

    // Giiker / Xiaomi 20-byte state + recent moves protocol
    if (serviceUuid.includes('aadb') || bytes.length === 20) {
      let raw = Array.from(bytes);
      // Encrypted Xiaomi / newer Giiker packets have 0xa7 marker at byte 18
      if (raw[18] === 0xa7) {
        const k1 = (raw[19] >> 4) & 0xf;
        const k2 = raw[19] & 0xf;
        const decoded: number[] = [];
        for (let i = 0; i < 18; i++) {
          const b = raw[i] + GIIKER_KEY[i + k1] + GIIKER_KEY[i + k2];
          decoded.push(b & 0xff);
        }
        raw = decoded;
      }

      // Skip initial state snapshot packet; decode live move from byte 16 high/low nibbles
      if (!this.initializedPacket) {
        this.initializedPacket = true;
        return;
      }

      const moveByte = raw[16];
      const faceIdx = (moveByte >> 4) & 0xf; // 1..6: B, D, L, U, R, F
      const amount = moveByte & 0xf; // 1 = CW, 2 = 180, 3 = CCW

      const faceLookup: Record<number, string> = {
        1: 'B',
        2: 'D',
        3: 'L',
        4: 'U',
        5: 'R',
        6: 'F',
      };
      const base = faceLookup[faceIdx];
      if (!base) return;
      const suffix = amount === 3 ? "'" : amount === 2 ? '2' : '';
      const token = `${base}${suffix}` as MoveToken;
      this.onPhysicalMove(token);
    }
  }
}

// Minimal WebBluetooth TypeScript ambient definitions for strict compilation without external @types/web-bluetooth
interface Bluetooth {
  requestDevice(options: Record<string, unknown>): Promise<BluetoothDevice>;
}
interface BluetoothDevice extends EventTarget {
  name?: string;
  gatt?: {
    connected: boolean;
    connect(): Promise<{
      getPrimaryServices(): Promise<
        Array<{
          uuid: string;
          getCharacteristics(): Promise<BluetoothRemoteGATTCharacteristic[]>;
        }>
      >;
    }>;
    disconnect(): void;
  };
}
interface BluetoothRemoteGATTCharacteristic extends EventTarget {
  properties: { notify: boolean };
  value?: DataView;
  startNotifications(): Promise<void>;
}
