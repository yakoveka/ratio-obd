/**
 * What can go wrong while talking to the car, as a code the screen words in its own language.
 *
 * `Error.message` and `raw.log` always carry the English {@link faultMessage}.
 */

/** One failure. `unknown` keeps the text of an error the app has no code for; `detail` is never translated. */
export type Fault =
  | { code: 'bluetooth-off' }
  | { code: 'no-adapter' }
  | { code: 'not-found'; name: string; seconds: number }
  | { code: 'no-characteristics' }
  | { code: 'connect-failed'; cause: Fault }
  | { code: 'disconnected' }
  | { code: 'no-reply'; cmd: string; seconds: number }
  | { code: 'notify-failed'; detail: string }
  | { code: 'write-failed'; detail: string }
  | { code: 'closed' }
  | { code: 'no-ecu' }
  | { code: 'trip-idle'; seconds: number }
  | { code: 'storage'; detail: string }
  | { code: 'unknown'; detail: string };

/** The English text of `fault`, as `raw.log` records it. */
export const faultMessage = (fault: Fault): string => {
  switch (fault.code) {
    case 'bluetooth-off':
      return 'Bluetooth not powered on';
    case 'no-adapter':
      return 'no OBD-II adapter selected';
    case 'not-found':
      return `BLE adapter "${fault.name}" not found in ${fault.seconds} s`;
    case 'no-characteristics':
      return 'no writable+notifiable characteristic pair found';
    case 'connect-failed':
      return `connect failed: ${faultMessage(fault.cause)}`;
    case 'disconnected':
      return 'BLE disconnected';
    case 'no-reply':
      return `no reply to ${fault.cmd} within ${fault.seconds} s`;
    case 'notify-failed':
      return `notify failed: ${fault.detail}`;
    case 'write-failed':
      return `write failed: ${fault.detail}`;
    case 'closed':
      return 'closed';
    case 'no-ecu':
      return 'no ECU answered 0100';
    case 'trip-idle':
      return `trip ended: no data for ${fault.seconds} s`;
    case 'storage':
      return `storage: ${fault.detail}`;
    case 'unknown':
      return fault.detail;
  }
};

/** An error that carries its {@link Fault}. */
export class FaultError extends Error {
  constructor(readonly fault: Fault) {
    super(faultMessage(fault));
    this.name = 'FaultError';
  }
}

/** The text of anything thrown. */
export const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** The fault behind anything thrown. */
export const toFault = (e: unknown): Fault =>
  e instanceof FaultError ? e.fault : { code: 'unknown', detail: errorText(e) };
