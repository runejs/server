import { createHash, randomBytes } from 'crypto';

/**
 * Which account a live session logs in as when nobody names one.
 *
 * Several agents can attach to one server at the same time, and the server refuses a second login to an account
 * that is already online, so each needs a name of its own. Deriving it from the Claude Code session id gives every
 * agent a distinct account, and gives one agent the same character back every time it reconnects during a session,
 * with whatever it has gathered or been given still in its inventory.
 */

export const SESSION_ID_VARIABLE = 'CLAUDE_CODE_SESSION_ID';

const PREFIX = 'claude';
/**
 * The login protocol carries the name as a base-37 long of up to twelve characters from a-z, 0-9 and space, but
 * the login server's decoder goes through a double on the way back, so anything above 2^53 comes out garbled.
 * Ten characters always fit; an eleventh does only when the name starts with an "a".
 */
const MAX_USERNAME_LENGTH = 10;
const SUFFIX_LENGTH = MAX_USERNAME_LENGTH - PREFIX.length;

/**
 * Stands in for the session id when the process was not started by Claude Code, so a process without one still
 * keeps a single identity for its lifetime.
 */
const processIdentity = randomBytes(16).toString('hex');

export const sessionUsername = (sessionId: string | undefined = process.env[SESSION_ID_VARIABLE]): string => {
    const digest = createHash('sha256')
        .update(sessionId || processIdentity)
        .digest();
    const suffix = BigInt(`0x${digest.subarray(0, 8).toString('hex')}`)
        .toString(36)
        .padStart(SUFFIX_LENGTH, '0');
    return PREFIX + suffix.slice(0, SUFFIX_LENGTH);
};
