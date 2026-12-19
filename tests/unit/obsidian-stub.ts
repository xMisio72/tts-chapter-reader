// Just enough of the Obsidian API for the modules under test to load.
export function getLanguage(): string {
  return 'en';
}
export class Notice {
  constructor(public message: string) {}
}
type Request = (options: unknown) => Promise<{ status: number; text: string; json: unknown }>;
let answer: Request | null = null;
/** Let a test answer the plugin's web requests; null takes that away again. */
export function setRequestUrl(fn: Request | null): void {
  answer = fn;
}
export async function requestUrl(options: unknown): Promise<unknown> {
  if (!answer) throw new Error('requestUrl is not available in unit tests');
  return answer(options);
}
export class App {}
