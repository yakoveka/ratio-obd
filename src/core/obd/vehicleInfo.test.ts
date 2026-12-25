/**
 * Mode 09 decoding: the text items of one reply, and the per-ECU reads over a fake dongle.
 */

import { decodeInfoText, readVehicleInfo } from './vehicleInfo';
import type { VehicleInfo } from './vehicleInfo';
import type { Link } from './session';

/** Replies by command, as the dongle returns them (ATH1, ATS0). */
class FakeLink implements Link {
  /** Every command the module sent, in order. */
  readonly sent: string[] = [];

  constructor(private readonly table: ReadonlyMap<string, string>) {}

  send = async (cmd: string): Promise<string> => {
    this.sent.push(cmd);
    const reply = this.table.get(cmd);
    if (reply === undefined) throw new Error(`command not in the table: ${cmd}`);
    return reply;
  };
}

const infoPayload = (pid: number, count: number, data: readonly number[]): Uint8Array =>
  Uint8Array.from([0x49, pid, count, ...data]);

/** The ASCII bytes of `s`, NUL-padded to `length`. */
const text = (s: string, length: number): number[] => [
  ...Array.from(s, (c: string): number => c.charCodeAt(0)),
  ...new Array<number>(length - s.length).fill(0),
];

// 49 00 + mask: 0E lists 02, 04 and 0A; 05 lists 02 and 04.
const MASK_0E = '18DAF10E06490050400000';
const MASK_05 = '18DAF10506490050000000';

// 0902: synthetic chassis number stored in 0E (GP50000001).
const VIN_0E = '18DAF10E100D490201475035\r18DAF10E2130303030303031\r\r';

// 0904: one 16-byte calibration ID as 05 stores it.
const CAL_05 = '18DAF10510134904014B3030\r18DAF10521312D3550362D4E\r18DAF10522333230000000\r\r';

// 090A: the 20-byte ECU name of 0E, space-padded.
const NAME_0E = '18DAF10E1017490A01484F4E\r18DAF10E21444120454E4749\r18DAF10E224E452020202020202020\r\r';

describe('decodeInfoText', () => {
  it('splits two 16-byte calibration IDs', () => {
    const payload = infoPayload(0x04, 2, [
      ...text('K001-5P6-N320', 16),
      ...text('XXXX-YYYY-ZZZZ', 16),
    ]);
    expect(decodeInfoText(payload, 16)).toEqual(['K001-5P6-N320', 'XXXX-YYYY-ZZZZ']);
  });

  it('drops an item that is only NULs', () => {
    const payload = infoPayload(0x04, 2, [...text('A', 16), ...new Array<number>(16).fill(0)]);
    expect(decodeInfoText(payload, 16)).toEqual(['A']);
  });

  it('takes the whole rest as one item when the length is null', () => {
    expect(decodeInfoText(infoPayload(0x02, 1, text('GP50000001', 10)), null)).toEqual(['GP50000001']);
  });
});

describe('readVehicleInfo', () => {
  it('reads what each ECU lists', async () => {
    const link = new FakeLink(
      new Map([
        ['0900', `${MASK_0E}\r${MASK_05}\r\r`],
        ['0902', VIN_0E],
        ['0904', CAL_05],
        ['090A', NAME_0E],
      ]),
    );
    const info: VehicleInfo = await readVehicleInfo(link);
    expect(link.sent).toEqual(['0900', '0902', '0904', '090A']);
    expect(info).toEqual({
      '0E': { vin: 'GP50000001', calibrationIds: [], ecuName: 'HONDA ENGINE' },
      '05': { vin: null, calibrationIds: ['K001-5P6-N320'], ecuName: null },
    });
  });

  it('returns nothing when no ECU answers 0900', async () => {
    const link = new FakeLink(new Map([['0900', 'NO DATA\r\r']]));
    expect(await readVehicleInfo(link)).toEqual({});
    expect(link.sent).toEqual(['0900']);
  });

  it('keeps going after a bus error on one request', async () => {
    const link = new FakeLink(
      new Map<string, string>([
        ['0900', '18DAF10E06490050000000'],
        ['0902', 'CAN ERROR\r\r'],
        ['0904', CAL_05.replaceAll('18DAF105', '18DAF10E')],
      ]),
    );
    expect(await readVehicleInfo(link)).toEqual({
      '0E': { vin: null, calibrationIds: ['K001-5P6-N320'], ecuName: null },
    });
    expect(link.sent).toEqual(['0900', '0902', '0904']);
  });
});
