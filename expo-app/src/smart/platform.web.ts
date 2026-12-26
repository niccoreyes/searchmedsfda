import { PAGE } from './address';

/** Where the server sends the browser back to. */
export const redirectAddress = () => location.origin + PAGE;

export const randomBytes = (length: number) => crypto.getRandomValues(new Uint8Array(length));

export const sha256 = async (text: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));

export const SILENT = 'Check the address and the connection. The server must also allow this app (CORS).';

export const REGISTER = 'opened at and sent back to';
