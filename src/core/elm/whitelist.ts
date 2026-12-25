/**
 * Read-only ELM327 command whitelist: the app never writes to the car.
 *
 * Port of `validate_command` from `tools/obd-logger/src/obd_logger/elm.py`. Mode 22 reads (DATA-01) are added here
 * only after they land in the logger's whitelist.
 */

// ELM AT config (physical/broadcast headers only), Mode 01 reads with 1-6 PIDs and an optional response count,
// Mode 03/07/0A DTC reads, Mode 02 freeze-frame 0 reads, Mode 06 on-board monitor reads and Mode 09 vehicle info
// (supported list, VIN, calibration IDs, CVNs, ECU name).
const ALLOWED =
  /^(?:AT(?:Z|E0|L0|S0|H0|H1|AT1|SP[0-9A]|SHDA0EF1|SHDA05F1|SHDB33F1)|01(?:[0-9A-F]{2}){1,6}[1-9]?|03|07|0A|02[0-9A-F]{2}00|06[0-9A-F]{2}|09(?:00|02|04|06|0A))$/;

/** A command outside the read-only whitelist was about to be sent to the dongle. */
export class ReadOnlyViolation extends Error {
  constructor(cmd: string) {
    super(`refusing to send non read-only command: ${JSON.stringify(cmd)}`);
    this.name = 'ReadOnlyViolation';
  }
}

/** Throws `ReadOnlyViolation` unless `cmd` is a whitelisted read-only ELM327 command (without the trailing `\r`). */
export const validateCommand = (cmd: string): void => {
  if (!ALLOWED.test(cmd)) throw new ReadOnlyViolation(cmd);
};
