/** Group-ride room codes: shared by the invite link, the auth pages and the lobby. */

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 5;

export function newRoomCode(): string {
  const r = crypto.getRandomValues(new Uint8Array(ROOM_CODE_LENGTH));
  return Array.from(r, (v) => ALPHABET[v % 32]).join('');
}

/** Normalise untrusted input. Returns '' unless it is a complete room code. */
export function cleanRoomCode(raw: string | null | undefined): string {
  const code = (raw ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return code.length === ROOM_CODE_LENGTH ? code : '';
}

/** Where to land once signed in: the group lobby if invited, else the dashboard. */
export function afterAuthPath(rawRoom: string | null | undefined): string {
  const code = cleanRoomCode(rawRoom);
  return code ? `/cycling?room=${code}` : '/dashboard';
}

/** Add the room code to an auth page link so it survives hopping between them. */
export function withRoom(path: string, rawRoom: string | null | undefined): string {
  const code = cleanRoomCode(rawRoom);
  if (!code) return path;
  return `${path}${path.includes('?') ? '&' : '?'}room=${code}`;
}

export function inviteUrl(code: string): string {
  return `${window.location.origin}/ride/${code}`;
}
