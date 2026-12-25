/**
 * Faults: the English message each code gives, and what an unknown error becomes.
 */

import { EN } from '../i18n/en';
import { RU } from '../i18n/ru';
import { FaultError, faultMessage, toFault, type Fault } from './fault';
import { LinkLost } from './session';

const MESSAGES: readonly (readonly [Fault, string])[] = [
  [{ code: 'bluetooth-off' }, 'Bluetooth not powered on'],
  [{ code: 'no-adapter' }, 'no OBD-II adapter selected'],
  [{ code: 'not-found', name: 'Veepeak', seconds: 15 }, 'BLE adapter "Veepeak" not found in 15 s'],
  [{ code: 'no-characteristics' }, 'no writable+notifiable characteristic pair found'],
  [
    { code: 'connect-failed', cause: { code: 'no-characteristics' } },
    'connect failed: no writable+notifiable characteristic pair found',
  ],
  [{ code: 'disconnected' }, 'BLE disconnected'],
  [{ code: 'no-reply', cmd: '010C', seconds: 5 }, 'no reply to 010C within 5 s'],
  [{ code: 'notify-failed', detail: 'boom' }, 'notify failed: boom'],
  [{ code: 'write-failed', detail: 'boom' }, 'write failed: boom'],
  [{ code: 'closed' }, 'closed'],
  [{ code: 'no-ecu' }, 'no ECU answered 0100'],
  [{ code: 'trip-idle', seconds: 180 }, 'trip ended: no data for 180 s'],
  [{ code: 'storage', detail: 'disk full' }, 'storage: disk full'],
  [{ code: 'unknown', detail: 'boom' }, 'boom'],
];

describe('faultMessage', () => {
  it.each(MESSAGES)('%j', (fault: Fault, message: string) => {
    expect(faultMessage(fault)).toBe(message);
    expect(new FaultError(fault).message).toBe(message);
    expect(EN.fault(fault)).toBe(message);
  });

  it.each(MESSAGES.filter(([fault]): boolean => fault.code !== 'unknown'))(
    '%j has its own Russian text',
    (fault: Fault, message: string) => {
      expect(RU.fault(fault)).toMatch(/[а-яё]/);
      expect(RU.fault(fault)).not.toContain(message);
    },
  );

  it('shows an unknown error as it is in Russian too', () => {
    expect(RU.fault({ code: 'unknown', detail: 'boom' })).toBe('boom');
  });
});

describe('toFault', () => {
  it('keeps the fault of a FaultError and of a LinkLost', () => {
    expect(toFault(new FaultError({ code: 'no-ecu' }))).toEqual({ code: 'no-ecu' });
    expect(toFault(new LinkLost({ code: 'disconnected' }))).toEqual({ code: 'disconnected' });
  });

  it('keeps the text of anything else', () => {
    expect(toFault(new LinkLost('stall'))).toEqual({ code: 'unknown', detail: 'stall' });
    expect(toFault(new Error('boom'))).toEqual({ code: 'unknown', detail: 'boom' });
    expect(toFault('boom')).toEqual({ code: 'unknown', detail: 'boom' });
  });
});
