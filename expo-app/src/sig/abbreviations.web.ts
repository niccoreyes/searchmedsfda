export async function readAbbreviations(): Promise<string> {
  const response = await fetch(require('../../assets/data/abbreviations.packgz') as string);
  if (!response.ok) throw new Error(`Abbreviations: HTTP ${response.status}`);
  return new Response(response.body!.pipeThrough(new DecompressionStream('gzip'))).text();
}
