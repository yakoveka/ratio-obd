import { loadRawLog, loadReadings, loadSupported, type Exchange } from './fixtures';

const RUN = 'sample-drive';
const head = loadRawLog(`${RUN}/head.raw.log`);
const cruise = loadRawLog(`${RUN}/cruise.raw.log`);

const reply = (log: { exchanges: Exchange[] }, command: string): string => {
  const found = log.exchanges.find((e) => e.command === command);
  if (found?.reply == null) throw new Error(`no reply to ${command}`);
  return found.reply;
};
const lines = (raw: string): string[] => raw.split('\r').filter((l) => l !== '');

describe(`golden fixtures from run ${RUN}`, () => {
  it('has a single-frame reply from both ECUs (0100)', () => {
    expect(lines(reply(head, '0100'))).toEqual(['18DAF10E064100BE3FA813', '18DAF10506410098188003']);
  });

  it('has a multi-frame Mode 06 reply (0601): first frame of 37 bytes plus 5 consecutive frames', () => {
    const frames = lines(reply(head, '0601'));
    expect(frames.map((f) => f.slice(8, 10))).toEqual(['10', '21', '22', '23', '24', '25']);
    expect(parseInt(frames[0]?.slice(9, 12) ?? '', 16)).toBe(37);
  });

  it('has NO DATA (0A)', () => {
    expect(lines(reply(head, '0A'))).toEqual(['NO DATA']);
  });

  it('has a multi-PID reply (010C0D) and the probe note', () => {
    expect(lines(reply(head, '010C0D'))).toEqual(['18DAF10E06410C00000D00']);
    expect(head.notes.map((n) => n.text)).toContain('probe multi-pid ok, response-count ok');
  });

  it('pairs the cruise 010C0D1 reply with its readings.csv rows', () => {
    // 18DAF10E 06 41 0C 1C34 0D 33 → rpm 0x1C34/4 = 1805, speed 0x33 = 51 km/h
    const i = cruise.exchanges.findLastIndex((e) => e.command === '010C0D1');
    const last = cruise.exchanges[i];
    const next = cruise.exchanges[i + 1];
    if (last?.replyT == null || next === undefined) throw new Error('fixture slice too short');
    expect(last.reply).toBe('18DAF10E06410C1C340D33\r\r');
    // The logger stamps rows when it writes them: after the reply, no later than the next command.
    const rows = loadReadings(`${RUN}/cruise.readings.csv`).filter(
      (r) => r.t >= (last.replyT ?? 0) && r.t <= next.t,
    );
    expect(rows.map((r) => [r.ecu, r.name, r.value])).toEqual([
      ['0E', 'rpm', 1805],
      ['0E', 'speed', 51],
    ]);
  });

  it('parses supported.json: 38 PIDs on 0E, 14 on 05', () => {
    const supported = loadSupported(`${RUN}/supported.json`);
    expect(supported['0E']).toHaveLength(38);
    expect(supported['05']).toHaveLength(14);
  });
});
