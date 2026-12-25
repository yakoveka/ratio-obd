import type { BleManagerLike, BleLink, GattCharacteristic, GattService } from './Transport';
import {
  DONGLE_NAME,
  ELM_SERVICE_UUID,
  SCAN_TIMEOUT_MS,
  connectDongle,
  pickCharacteristics,
} from './Transport';
import { LinkLost } from '../../core/obd/session';
import { ReadOnlyViolation } from '../../core/elm/whitelist';

const ELM_CHAR = 'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f';

const char = (
  uuid: string,
  flags: Omit<GattCharacteristic, 'uuid' | 'serviceUUID'> = {
    isNotifiable: false,
    isIndicatable: false,
    isWritableWithResponse: false,
    isWritableWithoutResponse: false,
  },
): GattCharacteristic => ({ serviceUUID: '', uuid, ...flags });

const service = (
  uuid: string,
  ...characteristics: GattCharacteristic[]
): GattService => ({
  uuid,
  characteristics: characteristics.map((c: GattCharacteristic): GattCharacteristic => ({ ...c, serviceUUID: uuid })),
});

// GATT layout from a Vgate iCar Pro 2S BLE dongle, 16-bit UUIDs expanded.
const ICAR: GattService[] = [
  service('0000180a-0000-1000-8000-00805f9b34fb', char('00002a25-0000-1000-8000-00805f9b34fb')),
  service(
    '000018f0-0000-1000-8000-00805f9b34fb',
    char('00002af0-0000-1000-8000-00805f9b34fb', {
      isNotifiable: true,
      isIndicatable: true,
      isWritableWithResponse: false,
      isWritableWithoutResponse: false,
    }),
    char('00002af1-0000-1000-8000-00805f9b34fb', {
      isNotifiable: false,
      isIndicatable: false,
      isWritableWithResponse: true,
      isWritableWithoutResponse: true,
    }),
  ),
  service(
    ELM_SERVICE_UUID,
    char(ELM_CHAR, {
      isNotifiable: true,
      isIndicatable: true,
      isWritableWithResponse: true,
      isWritableWithoutResponse: true,
    }),
  ),
  service(
    '0000ff12-0000-1000-8000-00805f9b34fb',
    char('0000ff14-0000-1000-8000-00805f9b34fb', {
      isNotifiable: true,
      isIndicatable: false,
      isWritableWithResponse: false,
      isWritableWithoutResponse: false,
    }),
    char('0000ff15-0000-1000-8000-00805f9b34fb', {
      isNotifiable: false,
      isIndicatable: false,
      isWritableWithResponse: false,
      isWritableWithoutResponse: true,
    }),
  ),
];

type MonitorListener = (
  error: { message: string } | null,
  characteristic: { value: string | null } | null,
) => void;
type DisconnectListener = () => void;

class FakeManager {
  /** Every write, decoded from base64. */
  readonly written: string[] = [];
  /** Which characteristic each write went to, and whether it wanted a response. */
  readonly writes: { characteristic: string; withResponse: boolean }[] = [];
  /** Device ids passed to `cancelDeviceConnection`. */
  readonly cancelled: string[] = [];
  /** Subscriptions removed so far. */
  readonly removed: string[] = [];
  /** The GATT tree `connectDongle` discovers; tests can replace it. */
  services: GattService[] = ICAR;
  /** When set, `connectToDevice` rejects with it. */
  connectError: Error | null = null;
  /** When set, the next write rejects with it. */
  writeError: Error | null = null;
  /** When false, the scan never reports a device. */
  findsDevice = true;
  monitor: MonitorListener | null = null;
  disconnected: DisconnectListener | null = null;

  onStateChange = (listener: (state: string) => void): { remove: () => void } => {
    // Like the real manager with `emitCurrentState`: emit after the caller has the subscription back.
    Promise.resolve()
      .then(() => listener('PoweredOn'))
      .catch(() => {});
    return { remove: (): void => {} };
  };

  startDeviceScan = (
    _uuids: null,
    _options: null,
    listener: (error: { message: string } | null, device: unknown) => void,
  ): Promise<void> => {
    if (this.findsDevice) listener(null, { id: 'dev1', name: null, localName: DONGLE_NAME });
    return Promise.resolve();
  };

  stopDeviceScan = jest.fn(async (): Promise<void> => {});

  connectToDevice = async (id: string): Promise<{ id: string }> => {
    if (this.connectError !== null) throw this.connectError;
    return { id };
  };

  discoverAllServicesAndCharacteristicsForDevice = async (): Promise<unknown> => ({});

  servicesForDevice = async (): Promise<GattService[]> => this.services;

  characteristicsForDevice = async (_id: string, serviceUUID: string): Promise<GattCharacteristic[]> =>
    this.services.find((s: GattService): boolean => s.uuid === serviceUUID)?.characteristics ?? [];

  monitorCharacteristicForDevice = (
    _id: string,
    _service: string,
    _uuid: string,
    listener: MonitorListener,
  ): { remove: () => void } => {
    this.monitor = listener;
    return {
      remove: (): void => {
        this.removed.push('monitor');
      },
    };
  };

  writeCharacteristicWithResponseForDevice = async (
    _id: string,
    _service: string,
    characteristicUUID: string,
    value: string,
  ): Promise<unknown> => {
    this.record(characteristicUUID, value, true);
    return {};
  };

  writeCharacteristicWithoutResponseForDevice = async (
    _id: string,
    _service: string,
    characteristicUUID: string,
    value: string,
  ): Promise<unknown> => {
    this.record(characteristicUUID, value, false);
    return {};
  };

  onDeviceDisconnected = (_id: string, listener: DisconnectListener): { remove: () => void } => {
    this.disconnected = listener;
    return {
      remove: (): void => {
        this.removed.push('disconnected');
      },
    };
  };

  cancelDeviceConnection = async (id: string): Promise<unknown> => {
    this.cancelled.push(id);
    return {};
  };

  notify = (text: string): void => {
    this.monitor?.(null, { value: btoa(text) });
  };

  failNotify = (message: string): void => {
    this.monitor?.({ message }, null);
  };

  disconnect = (): void => {
    this.disconnected?.();
  };

  private record(characteristicUUID: string, value: string, withResponse: boolean): void {
    if (this.writeError !== null) {
      const error = this.writeError;
      this.writeError = null;
      throw error;
    }
    this.written.push(atob(value));
    this.writes.push({ characteristic: characteristicUUID, withResponse });
  }
}

const connect = async (): Promise<{ fake: FakeManager; link: BleLink }> => {
  const fake = new FakeManager();
  const link = await connectDongle(fake as unknown as BleManagerLike);
  return { fake, link };
};

describe('pickCharacteristics', () => {
  it('prefers the ELM service', () => {
    const { write, notify } = pickCharacteristics(ICAR);
    expect(write.uuid).toBe(ELM_CHAR);
    expect(notify.uuid).toBe(ELM_CHAR);
  });

  it('falls back to the first non-standard pair', () => {
    const { write, notify } = pickCharacteristics(
      ICAR.filter((s: GattService): boolean => !s.uuid.toLowerCase().startsWith('e7810a71')),
    );
    expect(write.uuid).toBe('00002af1-0000-1000-8000-00805f9b34fb');
    expect(notify.uuid).toBe('00002af0-0000-1000-8000-00805f9b34fb');
  });

  it('throws LinkLost without a pair', () => {
    expect(() => pickCharacteristics([])).toThrow(LinkLost);
  });
});

describe('BleLink', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('connects to the ELM characteristic and writes without response', async () => {
    const { fake, link } = await connect();
    const reply = link.send('ATZ');
    fake.notify('ELM327 v2.3\r\r>');
    expect(await reply).toBe('ELM327 v2.3\r\r');
    expect(fake.written).toEqual(['ATZ\r']);
    expect(fake.writes).toEqual([{ characteristic: ELM_CHAR, withResponse: false }]);
  });

  it('buffers a reply fragmented across notifications', async () => {
    const { fake, link } = await connect();
    let settled = false;
    const reply = link.send('010C').then((text: string): string => {
      settled = true;
      return text;
    });
    fake.notify('18DAF10E04');
    await Promise.resolve();
    fake.notify('410C1AF8\r');
    await Promise.resolve();
    expect(settled).toBe(false);
    fake.notify('\r>');
    expect(await reply).toBe('18DAF10E04410C1AF8\r\r');
  });

  it('a stall raises LinkLost after 5 s and later sends fail too', async () => {
    jest.useFakeTimers();
    const { fake, link } = await connect();
    const reply = link.send('010C');
    const expectation = expect(reply).rejects.toThrow('no reply to 010C within 5 s');
    await jest.advanceTimersByTimeAsync(4999);
    await jest.advanceTimersByTimeAsync(1);
    await expectation;
    expect(link.lost).toEqual({ code: 'no-reply', cmd: '010C', seconds: 5 });
    const before = fake.written.length;
    await expect(link.send('010D')).rejects.toBeInstanceOf(LinkLost);
    expect(fake.written).toHaveLength(before);
  });

  it('a disconnect mid-poll fails the pending send and the next one', async () => {
    const { fake, link } = await connect();
    const reply = link.send('010C');
    fake.disconnect();
    await expect(reply).rejects.toThrow('BLE disconnected');
    await expect(link.send('010D')).rejects.toThrow('BLE disconnected');
  });

  it('a notify error is link lost', async () => {
    const { fake, link } = await connect();
    const reply = link.send('010C');
    fake.failNotify('boom');
    await expect(reply).rejects.toThrow('notify failed: boom');
    expect(link.lost).toEqual({ code: 'notify-failed', detail: 'boom' });
  });

  it('a rejected write is link lost', async () => {
    const { fake, link } = await connect();
    fake.writeError = new Error('write boom');
    await expect(link.send('ATZ')).rejects.toThrow('write failed: write boom');
    expect(link.lost).toEqual({ code: 'write-failed', detail: 'write boom' });
  });

  it('rejects a write command before it reaches the dongle', async () => {
    const { fake, link } = await connect();
    await expect(link.send('04')).rejects.toBeInstanceOf(ReadOnlyViolation);
    expect(fake.written).toEqual([]);
    const reply = link.send('ATZ');
    fake.notify('OK\r>');
    expect(await reply).toBe('OK\r');
  });

  it('close removes the subscriptions and disconnects', async () => {
    const { fake, link } = await connect();
    await link.close();
    expect(fake.removed).toEqual(['monitor', 'disconnected']);
    expect(fake.cancelled).toEqual(['dev1']);
    await expect(link.send('ATZ')).rejects.toBeInstanceOf(LinkLost);
  });
});

describe('connectDongle', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('connect failure is LinkLost and cancels the half-open connection', async () => {
    const fake = new FakeManager();
    fake.connectError = new Error('nope');
    await expect(connectDongle(fake as unknown as BleManagerLike)).rejects.toThrow(/^connect failed/);
    expect(fake.cancelled).toEqual(['dev1']);
  });

  it('a device without a notify characteristic is LinkLost and cancels', async () => {
    const fake = new FakeManager();
    fake.services = [
      service(
        '0000ff12-0000-1000-8000-00805f9b34fb',
        char('0000ff15-0000-1000-8000-00805f9b34fb', {
          isNotifiable: false,
          isIndicatable: false,
          isWritableWithResponse: false,
          isWritableWithoutResponse: true,
        }),
      ),
    ];
    await expect(connectDongle(fake as unknown as BleManagerLike)).rejects.toThrow(/^connect failed/);
    expect(fake.cancelled).toEqual(['dev1']);
  });

  it('scan timeout is LinkLost', async () => {
    jest.useFakeTimers();
    const fake = new FakeManager();
    fake.findsDevice = false;
    const promise = connectDongle(fake as unknown as BleManagerLike);
    const expectation = expect(promise).rejects.toThrow(
      'no BLE device with "IOS-Vlink" in its name found in 15 s',
    );
    await jest.advanceTimersByTimeAsync(SCAN_TIMEOUT_MS);
    await expectation;
    expect(fake.stopDeviceScan).toHaveBeenCalled();
  });
});
