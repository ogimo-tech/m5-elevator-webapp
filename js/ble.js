// 本物のパネル（M5Elevator-XXXX）と Web Bluetooth でつなぐ。
import { encode, NotifyParser } from './protocol.js';

export const SERVICE_UUID = '652e0001-223e-4b86-80f1-4e6295fa1e46';
const RX_CHAR_UUID = '652e0002-223e-4b86-80f1-4e6295fa1e46';
const TX_CHAR_UUID = '652e0003-223e-4b86-80f1-4e6295fa1e46';

export function bleSupported() {
  return typeof navigator !== 'undefined' && !!navigator.bluetooth;
}

export class PanelLink {
  constructor() {
    this.device = null;
    this.rx = null;
    this.parser = new NotifyParser();
    this.messageListeners = new Set();
    this.disconnectListeners = new Set();
    // GATT の書き込みは同時に出すと失敗するので、1本の Promise の鎖で順番に出す
    this.writeChain = Promise.resolve();
    this.encoder = new TextEncoder();
    this.decoder = new TextDecoder();
  }

  get name() {
    return this.device?.name ?? '';
  }

  async connect() {
    this.device = await navigator.bluetooth.requestDevice({
      filters: [{ namePrefix: 'M5Elevator-' }],
      optionalServices: [SERVICE_UUID],
    });
    this.device.addEventListener('gattserverdisconnected', () => {
      this.rx = null;
      for (const cb of this.disconnectListeners) cb();
    });
    await this.open();
  }

  async reconnect() {
    if (!this.device) throw new Error('まだ一度もつないでいません');
    await this.open();
  }

  async open() {
    const server = await this.device.gatt.connect();
    const service = await server.getPrimaryService(SERVICE_UUID);
    const rx = await service.getCharacteristic(RX_CHAR_UUID);
    const tx = await service.getCharacteristic(TX_CHAR_UUID);
    this.parser = new NotifyParser();
    tx.addEventListener('characteristicvaluechanged', (event) => {
      const text = this.decoder.decode(event.target.value);
      for (const msg of this.parser.push(text)) {
        for (const cb of this.messageListeners) cb(msg);
      }
    });
    await tx.startNotifications();
    this.rx = rx;
    this.writeChain = Promise.resolve();
  }

  send(cmd, ...args) {
    const line = encode(cmd, args.map(String));
    const bytes = this.encoder.encode(line);
    this.writeChain = this.writeChain
      .then(() => this.rx?.writeValueWithoutResponse(bytes))
      .catch((err) => console.warn('パネルへの送信に失敗:', line, err));
  }

  onMessage(cb) {
    this.messageListeners.add(cb);
    return () => this.messageListeners.delete(cb);
  }

  onDisconnect(cb) {
    this.disconnectListeners.add(cb);
    return () => this.disconnectListeners.delete(cb);
  }

  disconnect() {
    this.device?.gatt?.disconnect();
  }
}
