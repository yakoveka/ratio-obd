/**
 * BLE transport: find the dongle, pick its ELM data characteristics and run ELM327 commands over one connection.
 *
 * Port of `ble.py` from `tools/obd-logger/src/obd_logger/ble.py`. Every write passes {@link validateCommand}; no other
 * code may write to the characteristic.
 */

import { State } from 'react-native-ble-plx';
import type { BleManager, Characteristic, Device, Subscription } from 'react-native-ble-plx';
import { validateCommand } from '../../core/elm/whitelist';
import { errorText, toFault, type Fault } from '../../core/obd/fault';
import { LinkLost } from '../../core/obd/session';
import type { ClosableLink } from '../../core/obd/session';

/** The Vgate dongle's advertised name. */
export const DONGLE_NAME = 'IOS-Vlink';
/** The Vgate ELM data service seen on the real iCar Pro 2S. */
export const ELM_SERVICE_UUID = 'e7810a71-73ae-499d-8c15-faa9aef0c3f2';
/** How long one command waits for its `>` prompt before the link is declared lost. */
export const REPLY_TIMEOUT_MS = 5000;
/** How long a scan waits for the dongle. */
export const SCAN_TIMEOUT_MS = 15000;
/** How long to wait for the adapter to report `PoweredOn`. */
export const POWER_TIMEOUT_MS = 10000;

// Generic Access / Generic Attribute / Device Information / Battery: never the ELM data channel.
const STANDARD_SERVICE_PREFIXES = ['00001800', '00001801', '0000180a', '0000180f'];

/** The subset of `BleManager` the transport uses; a test can stand in for it without the native module. */
export type BleManagerLike = Pick<
  BleManager,
  | 'onStateChange'
  | 'startDeviceScan'
  | 'stopDeviceScan'
  | 'connectToDevice'
  | 'discoverAllServicesAndCharacteristicsForDevice'
  | 'servicesForDevice'
  | 'characteristicsForDevice'
  | 'monitorCharacteristicForDevice'
  | 'writeCharacteristicWithResponseForDevice'
  | 'writeCharacteristicWithoutResponseForDevice'
  | 'onDeviceDisconnected'
  | 'cancelDeviceConnection'
>;

/** The six characteristic flags the transport cares about, independent of the native object. */
export interface GattCharacteristic {
  serviceUUID: string;
  uuid: string;
  isNotifiable: boolean;
  isIndicatable: boolean;
  isWritableWithResponse: boolean;
  isWritableWithoutResponse: boolean;
}

/** One discovered service and its characteristics. */
export interface GattService {
  uuid: string;
  characteristics: GattCharacteristic[];
}

/**
 * Picks the (write, notify) pair: the ELM service when present, otherwise the first pair outside the standard
 * GAP/GATT/DIS/battery services. Port of `pick_characteristics` from `ble.py`.
 */
export const pickCharacteristics = (
  services: GattService[],
): { write: GattCharacteristic; notify: GattCharacteristic } => {
  const candidates = services.filter(
    (s: GattService): boolean =>
      !STANDARD_SERVICE_PREFIXES.some((prefix: string): boolean => s.uuid.toLowerCase().startsWith(prefix)),
  );
  const preferred = candidates.filter((s: GattService): boolean => s.uuid.toLowerCase() === ELM_SERVICE_UUID);
  let write: GattCharacteristic | null = null;
  let notify: GattCharacteristic | null = null;
  for (const service of preferred.length > 0 ? preferred : candidates) {
    for (const ch of service.characteristics) {
      if (write === null && (ch.isWritableWithResponse || ch.isWritableWithoutResponse)) write = ch;
      if (notify === null && (ch.isNotifiable || ch.isIndicatable)) notify = ch;
    }
  }
  if (write === null || notify === null) throw new LinkLost({ code: 'no-characteristics' });
  return { write, notify };
};

/**
 * One BLE connection: buffers notifications until the `>` prompt and implements {@link ClosableLink}.
 *
 * Created by {@link connectDongle} only, after the notify monitor is in place.
 */
export class BleLink implements ClosableLink {
  /** Text received from the notify characteristic since the last write. */
  buffer = '';
  /** Why the link is dead, or `null` while it still works. */
  lost: Fault | null = null;
  /** The command waiting for its `>` prompt, if any. */
  pending: {
    resolve: (reply: string) => void;
    reject: (e: LinkLost) => void;
    timer: ReturnType<typeof setTimeout>;
  } | null = null;
  /** Subscriptions removed by {@link close}. */
  subscriptions: Subscription[] = [];

  constructor(
    private readonly manager: BleManagerLike,
    private readonly deviceId: string,
    private readonly write: GattCharacteristic,
    notify: GattCharacteristic,
  ) {
    this.subscriptions.push(
      manager.monitorCharacteristicForDevice(deviceId, notify.serviceUUID, notify.uuid, (error, c) => {
        if (error) {
          this.fail({ code: 'notify-failed', detail: error.message });
          return;
        }
        if (c?.value) {
          this.buffer += atob(c.value);
          if (this.buffer.includes('>') && this.pending !== null) {
            const { pending } = this;
            clearTimeout(pending.timer);
            pending.resolve(this.buffer.split('>')[0] ?? '');
            this.pending = null;
          }
        }
      }),
    );
    this.subscriptions.push(manager.onDeviceDisconnected(deviceId, () => this.fail({ code: 'disconnected' })));
  }

  /** Marks the link lost, failing the in-flight command; the first reason wins. */
  private fail(reason: Fault): void {
    if (this.lost !== null) return;
    this.lost = reason;
    const { pending } = this;
    if (pending === null) return;
    clearTimeout(pending.timer);
    pending.reject(new LinkLost(reason));
    this.pending = null;
  }

  /** Sends one whitelisted command (no terminator) and resolves with the reply text up to the `>` prompt. */
  send = async (cmd: string): Promise<string> => {
    validateCommand(cmd);
    if (this.lost !== null) throw new LinkLost(this.lost);
    this.buffer = '';
    const reply = new Promise<string>((resolve, reject) => {
      this.pending = {
        resolve,
        reject,
        timer: setTimeout(
          () => this.fail({ code: 'no-reply', cmd, seconds: REPLY_TIMEOUT_MS / 1000 }),
          REPLY_TIMEOUT_MS,
        ),
      };
    });
    const base64 = btoa(`${cmd}\r`);
    try {
      if (this.write.isWritableWithoutResponse) {
        await this.manager.writeCharacteristicWithoutResponseForDevice(
          this.deviceId,
          this.write.serviceUUID,
          this.write.uuid,
          base64,
        );
      } else {
        await this.manager.writeCharacteristicWithResponseForDevice(
          this.deviceId,
          this.write.serviceUUID,
          this.write.uuid,
          base64,
        );
      }
    } catch (e: unknown) {
      this.fail({ code: 'write-failed', detail: errorText(e) });
    }
    return reply;
  };

  /** Unsubscribes, drops the half-open connection and fails the in-flight command. Never throws. */
  close = async (): Promise<void> => {
    this.fail({ code: 'closed' });
    for (const sub of this.subscriptions) sub.remove();
    await this.manager.cancelDeviceConnection(this.deviceId).catch(() => {});
  };
}

/** Resolves when the adapter reports `PoweredOn`; rejects with {@link LinkLost} after 10 s. */
const waitPoweredOn = (manager: BleManagerLike): Promise<void> =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      sub.remove();
      reject(new LinkLost({ code: 'bluetooth-off' }));
    }, POWER_TIMEOUT_MS);
    const sub = manager.onStateChange((state) => {
      if (state === State.PoweredOn) {
        clearTimeout(timer);
        sub.remove();
        resolve();
      }
    }, true);
  });

/** Scans until a device whose name contains `namePart` shows up; rejects with {@link LinkLost} after 15 s. */
const scanFor = (manager: BleManagerLike, namePart: string): Promise<Device> =>
  new Promise<Device>((resolve, reject) => {
    const timer = setTimeout(() => {
      manager.stopDeviceScan().catch(() => {});
      reject(new LinkLost({ code: 'not-found', name: namePart, seconds: SCAN_TIMEOUT_MS / 1000 }));
    }, SCAN_TIMEOUT_MS);
    manager
      .startDeviceScan(null, null, (error, device) => {
        if (error) {
          clearTimeout(timer);
          manager.stopDeviceScan().catch(() => {});
          reject(new LinkLost(error.message));
          return;
        }
        const name = (device?.localName ?? device?.name ?? '').toLowerCase();
        if (device && name.includes(namePart.toLowerCase())) {
          clearTimeout(timer);
          manager.stopDeviceScan().catch(() => {});
          resolve(device);
        }
      })
      .catch((e: unknown) => {
        clearTimeout(timer);
        reject(new LinkLost(errorText(e)));
      });
  });

/**
 * Finds the dongle by name, connects, discovers its GATT tree and opens a {@link BleLink} on the ELM pair.
 * Any failure to power on, find or connect is a {@link LinkLost}; a half-open connection is dropped so the retry can
 * take the dongle (it accepts one connection at a time).
 */
export const connectDongle = async (
  manager: BleManagerLike,
  namePart: string = DONGLE_NAME,
): Promise<BleLink> => {
  await waitPoweredOn(manager);
  const device = await scanFor(manager, namePart);
  try {
    await manager.connectToDevice(device.id);
    await manager.discoverAllServicesAndCharacteristicsForDevice(device.id);
    const services = await manager.servicesForDevice(device.id);
    const gatt: GattService[] = [];
    for (const service of services) {
      const characteristics = await manager.characteristicsForDevice(device.id, service.uuid);
      gatt.push({
        uuid: service.uuid,
        characteristics: characteristics.map(
          (c: Characteristic): GattCharacteristic => ({
            serviceUUID: c.serviceUUID,
            uuid: c.uuid,
            isNotifiable: c.isNotifiable,
            isIndicatable: c.isIndicatable,
            isWritableWithResponse: c.isWritableWithResponse,
            isWritableWithoutResponse: c.isWritableWithoutResponse,
          }),
        ),
      });
    }
    const { write, notify } = pickCharacteristics(gatt);
    return new BleLink(manager, device.id, write, notify);
  } catch (e: unknown) {
    await manager.cancelDeviceConnection(device.id).catch(() => {});
    throw new LinkLost({ code: 'connect-failed', cause: toFault(e) });
  }
};
