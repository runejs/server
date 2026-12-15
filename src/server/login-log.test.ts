import { redactLoginPasswords, withoutPassword } from './login-log';

describe('login log redaction', () => {
    test('a login line keeps the username and loses the password, slashes in it included', () => {
        expect(withoutPassword('Login request: promises/hunter2')).toBe('Login request: promises');
        expect(withoutPassword('Login request: sir kay/a/b/c')).toBe('Login request: sir kay');
    });

    test('every other message is left alone', () => {
        expect(withoutPassword('promises attempted to login but received error code 3.')).toBe(
            'promises attempted to login but received error code 3.',
        );
    });

    test('the wrapped logger never receives the password', () => {
        const seen: unknown[][] = [];
        const log = { info: (...args: unknown[]) => seen.push(args) };
        redactLoginPasswords(log);
        log.info('Login request: promises/hunter2');
        log.info({ id: 1 }, 'Login request: kay/pie');
        log.info('Login server listening');
        expect(seen).toEqual([['Login request: promises'], [{ id: 1 }, 'Login request: kay'], ['Login server listening']]);
    });
});
