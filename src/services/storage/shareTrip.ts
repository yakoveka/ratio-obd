import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { SqlDb } from './Database';
import { folderName, tripFiles } from './Export';

/** Writes the trip's logger-format folder to the cache (replacing an earlier export) and opens the share sheet. */
export const shareTrip = async (db: SqlDb, id: string, startedAt: string): Promise<void> => {
  const files = await tripFiles(db, id);
  const dir = new Directory(Paths.cache, 'exports', folderName(startedAt));
  dir.create({ intermediates: true, overwrite: true });
  for (const [name, content] of Object.entries(files)) await new File(dir, name).write(content);
  await Sharing.shareAsync(dir.uri);
};
