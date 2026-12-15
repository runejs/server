/**
 * @runejs/login-server logs every login as "Login request: <username>/<password>", the password in plain text. The
 * package exports no way to change that line, so the login process wraps the shared logger's `info` and keeps only
 * the username. Nothing else it logs is touched.
 */
const LOGIN_REQUEST = /^Login request: ([^/]*)\//;

export interface InfoLogger {
    info: (...args: any[]) => unknown;
}

/** What a login line becomes: the username kept, the password gone. Any other message is returned as it was. */
export const withoutPassword = (message: string): string => {
    const match = LOGIN_REQUEST.exec(message);
    return match ? `Login request: ${match[1]}` : message;
};

export const redactLoginPasswords = (log: InfoLogger): void => {
    const info = log.info.bind(log);
    log.info = (...args: any[]) => info(...args.map(arg => (typeof arg === 'string' ? withoutPassword(arg) : arg)));
};
