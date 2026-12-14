/** One login, as the login log keeps it. */
export interface LoginEntry {
    /** Increases by one per login since the server started: ask for everything after the last one you saw. */
    id: number;
    username: string;
    /** Epoch milliseconds. */
    at: number;
    /** The login created the account. */
    newAccount: boolean;
    /** The version a release client reported; absent for a development client, or one that has not reported yet. */
    clientVersion?: number;
}

/** The most recent logins since the server started, oldest first, at most `capacity` of them. */
export class LoginLog {
    private readonly entries: LoginEntry[] = [];
    private nextId = 1;

    public constructor(private readonly capacity = 200) {}

    public add(entry: Omit<LoginEntry, 'id'>): LoginEntry {
        const added = { id: this.nextId++, ...entry };
        this.entries.push(added);
        if (this.entries.length > this.capacity) {
            this.entries.shift();
        }
        return added;
    }

    /**
     * The logins after `afterId`, oldest first. `latest` is the newest id handed out, so a watcher that starts late
     * can begin from it without replaying history.
     */
    public after(afterId = 0): { latest: number; logins: LoginEntry[] } {
        return { latest: this.nextId - 1, logins: this.entries.filter(entry => entry.id > afterId) };
    }
}
