import { loadRawLog } from '../../../test/fixtures';
import { ReadOnlyViolation, validateCommand } from './whitelist';

describe('allowed (ported from test_elm.py)', () => {
  it.each([
    'ATZ',
    'ATE0',
    'ATSP7',
    '0100',
    '0105',
    '01A0',
    '0120',
    '03',
    '07',
    '0A',
    '020200',
    '020C00',
    '0600',
    '0601',
    'ATSHDA0EF1',
    'ATSHDA05F1',
    'ATSHDB33F1',
    '010C0D',
    '010C1',
    '010C0D1',
    '010C0D050B0F11',
    '0900',
    '0902',
    '0904',
    '0906',
    '090A',
  ])('accepts %s', (cmd: string) => {
    expect(() => validateCommand(cmd)).not.toThrow();
  });
});

describe('rejected (ported from test_elm.py)', () => {
  it.each([
    '04',
    '09',
    '0901',
    '0908',
    '0902 ',
    '09021',
    '090200',
    '2201',
    'ATSH18DA1DF1',
    '14',
    '0300',
    '0105 ',
    '0400',
    '08',
    '0800',
    '0A00',
    '0201',
    '020C01',
    '06',
    '22F190',
    '2E0101',
    '3101',
    '03 ',
    '0a',
    'ATSHDA1DF1',
    'ATSHDA0EF2',
    'ATSH DA0EF1',
    'ATSH18DA0EF1',
    'ATSHDB33F',
    '010C0D050B0F1112',
    '010C0',
    '01',
    '01G0',
  ])('rejects %j', (cmd: string) => {
    expect(() => validateCommand(cmd)).toThrow(ReadOnlyViolation);
  });
});

describe('rejected: writes and anything outside the whitelist', () => {
  it.each(['04', '0400'])('rejects Mode 04 clear codes %s', (cmd: string) => {
    expect(() => validateCommand(cmd)).toThrow(ReadOnlyViolation);
  });

  it.each(['08', '0800', '080100'])('rejects Mode 08 control %s', (cmd: string) => {
    expect(() => validateCommand(cmd)).toThrow(ReadOnlyViolation);
  });

  it.each(['2E0101', '2E201200', '3101', '310100FF'])('rejects Mode 2E write by id / Mode 31 routine control %s', (cmd: string) => {
    expect(() => validateCommand(cmd)).toThrow(ReadOnlyViolation);
  });

  it.each(['ATSHDBEFF1', 'ATSHDA11F1', 'ATSH18DA0EF1', 'ATSHDA1DF1', 'ATSH7E0'])('rejects other ATSH value %s', (cmd: string) => {
    expect(() => validateCommand(cmd)).toThrow(ReadOnlyViolation);
  });

  it.each(['222012', '222010', '222001', '22F190', '2201', '22266C'])('rejects Mode 22 read %s', (cmd: string) => {
    expect(() => validateCommand(cmd)).toThrow(ReadOnlyViolation);
  });

  it.each(['', 'ATZ\r', 'ATZ\n', 'ATZ\r04', '0100\r04', '0100\n04', 'atz', 'ATz', ' 0100', 'ATMA', 'ATPP', 'ATWS', 'ATD'])(
    'rejects injection and malformed %j',
    (cmd: string) => {
      expect(() => validateCommand(cmd)).toThrow(ReadOnlyViolation);
    },
  );
});

describe('golden: every command the logger sent on the car', () => {
  const RUN = 'sample-drive';
  const commands = [
    ...new Set(
      [...loadRawLog(`${RUN}/head.raw.log`).exchanges, ...loadRawLog(`${RUN}/cruise.raw.log`).exchanges].map(
        (exchange): string => exchange.command,
      ),
    ),
  ];

  it('has commands in the fixtures', () => {
    expect(commands.length).toBeGreaterThan(0);
  });

  it.each(commands)('accepts %s', (cmd: string) => {
    expect(() => validateCommand(cmd)).not.toThrow();
  });
});
