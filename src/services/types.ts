export interface ObdReading {
  timestamp: string;
  rpm: number | null;
  speed: number | null;
  coolantTemp: number | null;
  engineLoad: number | null;
  throttle: number | null;
  stftBank1: number | null;
  ltftBank1: number | null;
  intakeTemp: number | null;
  inferredGear: number | null;
  clutchSlipPct: number | null;
}

export interface Trip {
  id: string;
  startedAt: string;
  endedAt: string | null;
  synced: boolean;
}
