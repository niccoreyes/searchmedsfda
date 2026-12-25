import type { GamotPack } from './pack';

export async function readGamotPack(): Promise<GamotPack> {
  const response = await fetch(require('../../assets/data/yakap.packgz') as string);
  if (!response.ok) throw new Error(`GAMOT list: HTTP ${response.status}`);
  return new Response(response.body!.pipeThrough(new DecompressionStream('gzip'))).json();
}
