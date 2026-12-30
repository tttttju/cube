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

export type SmartCubeOrientation = 'yellow_top' | 'white_top';

/**
 * Decode a 20-byte Giiker / Xiaomi smart cube notification packet into a MoveToken.
 * Hardware faces are fixed by physical color:
 * 1=Blue, 2=Yellow, 3=Orange, 4=White, 5=Red, 6=Green.
 * - Under PRISM CUBE's default 'yellow_top' (Yellow=U, White=D, Green=F, Orange=R, Red=L, Blue=B):
 *   1->B, 2->U, 3->R, 4->D, 5->L, 6->F.
 * - Under classic 'white_top' (White=U, Yellow=D, Green=F, Red=R, Orange=L, Blue=B):
 *   1->B, 2->D, 3->L, 4->U, 5->R, 6->F.
 */
export function decodeGiikerPacket(
  bytes: Uint8Array,
  orientation: SmartCubeOrientation = 'yellow_top'
): MoveToken | null {
  if (bytes.length < 17) return null;

  let raw = Array.from(bytes);
  // Encrypted Xiaomi / newer Giiker packets carry 0xa7 marker at byte 18
  if (raw.length >= 20 && raw[18] === 0xa7) {
    const k1 = (raw[19] >> 4) & 0xf;
    const k2 = raw[19] & 0xf;
    const decoded: number[] = [];
    for (let i = 0; i < 18; i++) {
      const b = raw[i] + GIIKER_KEY[i + k1] + GIIKER_KEY[i + k2];
      decoded.push(b & 0xff);
    }
    raw = decoded;
  }

  const moveByte = raw[16];
  const faceIdx = (moveByte >> 4) & 0xf; // 1..6: Blue, Yellow, Orange, White, Red, Green
  const amount = moveByte & 0xf; // 1 = CW, 2 = 180, 3 = CCW

  const faceLookup: Record<number, string> =
    orientation === 'yellow_top'
      ? { 1: 'B', 2: 'U', 3: 'R', 4: 'D', 5: 'L', 6: 'F' }
      : { 1: 'B', 2: 'D', 3: 'L', 4: 'U', 5: 'R', 6: 'F' };

  const base = faceLookup[faceIdx];
  if (!base || amount < 1 || amount > 3) return null;
  const suffix = amount === 3 ? "'" : amount === 2 ? '2' : '';
  return `${base}${suffix}` as MoveToken;
}

/**
 * WebBluetooth Smart Cube Adapter:
 * Connects physical Giiker / Xiaomi Bluetooth smart cubes (with reserved GATT scan filters for GAN / MoYu)
 * directly to PRISM CUBE's input bus so turning a physical smart cube turns the 3D holographic cube live!
 */
export class BluetoothCubeAdapter {
  private device: BluetoothDevice | null = null;
  private initializedPacket = false;
  private onPhysicalMove: (token: MoveToken) => void;
  private onStatusChange: (status: BluetoothStatus) => void;
  private orientation: SmartCubeOrientation;

  constructor(
    onPhysicalMove: (token: MoveToken) => void,
    onStatusChange: (status: BluetoothStatus) => void,
    orientation: SmartCubeOrientation = 'yellow_top'
  ) {
    this.onPhysicalMove = onPhysicalMove;
    this.onStatusChange = onStatusChange;
    this.orientation = orientation;
  }

  public isSupported(): boolean {
    return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
  }

  public async connect(): Promise<void> {
    if (!this.isSupported()) {
      this.onStatusChange({
        supported: false,
        connected: false,
        message: '当前浏览器未开启 WebBluetooth（iPadOS Safari 暂不支持，可在桌面/安卓 Chrome，或 iPad 端使用 Bluefy 浏览器连接蓝牙魔方）',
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
          '0000fff0-0000-1000-8000-00805f9b34fb', // GAN v1 / MoYu (reserved)
          '6e400001-b5a3-f393-e0a9-e50e24dcca9e', // GAN v2 / UART (reserved)
          '28be4a4a-cd67-11e9-a32f-2a2ae2dbcce4', // GAN i3 / i Carry (reserved)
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
          ? `已连接【${device.name || '智能魔方'}】！请按“黄顶白底绿前”握持真魔方，拧动即实时同步`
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
    if (bytes.length < 17) return;

    // Giiker / Xiaomi 20-byte state + recent moves protocol
    if (serviceUuid.includes('aadb') || bytes.length === 20) {
      // Skip initial state snapshot packet; decode live move from subsequent notifications
      if (!this.initializedPacket) {
        this.initializedPacket = true;
        return;
      }

      const token = decodeGiikerPacket(bytes, this.orientation);
      if (token) {
        this.onPhysicalMove(token);
      }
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
