import { LoginLog } from './login-log';

describe('the login log', () => {
    test('hands out increasing ids and returns what came after one', () => {
        const log = new LoginLog();
        log.add({ username: 'promises', at: 1, newAccount: false, clientVersion: 2 });
        log.add({ username: 'gawain', at: 2, newAccount: true });
        expect(log.after().logins.map(entry => entry.id)).toEqual([1, 2]);
        expect(log.after(1)).toEqual({ latest: 2, logins: [{ id: 2, username: 'gawain', at: 2, newAccount: true }] });
        expect(log.after(2)).toEqual({ latest: 2, logins: [] });
    });

    test('keeps only the most recent logins, and its ids keep counting', () => {
        const log = new LoginLog(2);
        for (const name of ['a', 'b', 'c']) {
            log.add({ username: name, at: 0, newAccount: false });
        }
        expect(log.after().logins.map(entry => entry.username)).toEqual(['b', 'c']);
        expect(log.after().latest).toBe(3);
    });
});
