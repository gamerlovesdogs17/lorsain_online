export function commonsTitleFromUrl(url: string): string | null;
export function sourceIdForAhdRow(row: { id: string }): string;
export function resolveExistingSourceIds(
  existingEntries: Array<Record<string, unknown>>,
  ahdRows: Array<{ id: string; url: string }>
): { entries: Array<Record<string, unknown> & { sourceId: string }>; repaired: number };
export function nextPortraitNumber(existingEntries: Array<{ id?: string }>): number;
export function allocatePortraitId(sequence: number): string;
export function assignNewPortraitIds<T>(
  successfulItems: T[],
  startNumber: number
): Array<T & { id: string }>;
export function commitPortraitUpdate(options: {
  assetRoot: string;
  cataloguePath: string;
  noticePath: string;
  newEntries: Array<{ entry: { id: string }; output: Buffer }>;
  catalogue: unknown;
  notice: string;
  pid: number;
}): { writtenAssets: string[] };
export function main(): Promise<void>;
