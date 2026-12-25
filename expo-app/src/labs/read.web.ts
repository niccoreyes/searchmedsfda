import type { LabPack } from './pack';

/** About a fifth of a megabyte, so it is only fetched once lab requests are opened. */
export async function readLabPack(): Promise<LabPack> {
  const response = await fetch(require('../../assets/data/labs.packgz') as string);
  if (!response.ok) throw new Error(`Lab tests: HTTP ${response.status}`);
  return new Response(response.body!.pipeThrough(new DecompressionStream('gzip'))).json();
}
