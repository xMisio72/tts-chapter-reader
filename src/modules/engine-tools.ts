import type { App } from 'obsidian';

/** Small things every voice and translation service over the network needs. */

/** An error whose message is written for the listener. */
export class EngineError extends Error {}

export function readSecret(app: App, name: string): string {
  if (!name) return '';
  try {
    return app.secretStorage.getSecret(name) ?? '';
  } catch {
    return '';
  }
}

export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

/** Pull a readable reason out of an API error response. */
export function describeFailure(status: number, body: string, who = 'The voice server'): string {
  let detail = '';
  try {
    const json = JSON.parse(body) as { error?: { message?: string } | string; detail?: unknown; message?: string };
    if (typeof json.error === 'string') detail = json.error;
    else if (json.error?.message) detail = json.error.message;
    else if (typeof json.detail === 'string') detail = json.detail;
    else if (json.message) detail = json.message;
  } catch {
    detail = body.slice(0, 200);
  }
  const hint =
    status === 401 || status === 403
      ? ' Check the API key.'
      : status === 404
        ? ' Check the server address and the model name.'
        : status === 429
          ? ' The rate limit or quota is used up.'
          : '';
  return `${who} answered ${status}${detail ? `: ${detail}` : ''}.${hint}`;
}
