import type { LoginEntry } from '../../plugins/player/login-log';

export interface Page {
    /** What the operator's phone shows first: who logged in. */
    summary: string;
    /** One line per login, the newest last, with the ones from earlier pages kept for context. */
    detail: string;
}

export interface LoginAlertOptions {
    /** Usernames that never alert: the operator's own. */
    ignore: string[];
    /** How long to gather logins before one page goes out, so a burst is one notification. */
    batchMs: number;
    /** How many earlier login lines each page repeats. */
    history: number;
}

const time = (at: number): string => new Date(at).toISOString().slice(11, 16);

const describe = (login: LoginEntry): string =>
    `${time(login.at)} UTC  ${login.username}${login.newAccount ? '  (new account)' : ''}${
        login.clientVersion !== undefined ? `  client v${login.clientVersion}` : ''
    }`;

/** Decides when the operator is paged about logins, and what the page says. */
export class LoginAlerts {
    private readonly ignore: Set<string>;
    private pending: LoginEntry[] = [];
    private firstPendingAt: number | null = null;
    private readonly earlier: string[] = [];

    public constructor(private readonly options: LoginAlertOptions) {
        this.ignore = new Set(options.ignore.map(name => name.toLowerCase()));
    }

    /** Takes logins from the server; the operator's own are dropped. */
    public feed(logins: LoginEntry[], now: number): void {
        const others = logins.filter(login => !this.ignore.has(login.username.toLowerCase()));
        if (others.length === 0) {
            return;
        }
        this.pending.push(...others);
        this.firstPendingAt ??= now;
    }

    /** The page to send once the batch window has passed since the first unsent login, or null. */
    public due(now: number): Page | null {
        if (this.firstPendingAt === null || now - this.firstPendingAt < this.options.batchMs) {
            return null;
        }
        const names = [...new Set(this.pending.map(login => login.username))];
        const lines = this.pending.map(describe);
        const earlier = this.earlier.slice(-this.options.history);
        const summary = `LOGIN on RuneJS: ${names.join(', ')}`;
        const page: Page = {
            summary: summary.length > 480 ? `${summary.slice(0, 477)}...` : summary,
            detail: [...lines, ...(earlier.length > 0 ? ['', 'Earlier:', ...earlier] : [])].join('\n'),
        };
        return page;
    }

    /** The page went out: its logins become history. */
    public sent(): void {
        this.earlier.push(...this.pending.map(describe));
        this.earlier.splice(0, Math.max(0, this.earlier.length - this.options.history));
        this.pending = [];
        this.firstPendingAt = null;
    }
}
