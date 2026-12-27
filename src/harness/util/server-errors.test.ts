import { logger } from '@runejs/common';
import { expectServerError, serverErrors, tellServerErrors, watchServerErrors } from './server-errors';

describe("the watch over the server's errors", () => {
    const written: jest.SpyInstance = jest.spyOn(logger, 'error').mockImplementation(() => undefined as never);
    const out = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    beforeEach(() => {
        delete process.env.RUNEJS_SERVER_ERRORS;
        watchServerErrors();
        [written, out].forEach(spy => spy.mockClear());
    });
    afterAll(() => out.mockRestore());

    it('tells each kind once, with how often, and fails the scene', () => {
        logger.error('Tick 5, rs:goblin failed');
        logger.error('Tick 6, rs:goblin failed');
        logger.error(new TypeError('nothing there'));
        expect(serverErrors()).toEqual([
            expect.stringMatching(/^Tick 5, rs:goblin failed .*, 2 times$/),
            expect.stringMatching(/^TypeError: nothing there /),
        ]);
        expect(tellServerErrors).toThrow('The server wrote errors into its log');
        expect(out).toHaveBeenCalledWith(expect.stringMatching(/^SERVER ERROR: Tick 5.* \| TypeError/));
        // They are in the log all the same
        expect(written).toHaveBeenCalledTimes(3);
    });

    it('is a line alone where that is asked for', () => {
        process.env.RUNEJS_SERVER_ERRORS = 'line';
        logger.error('something');
        expect(tellServerErrors).not.toThrow();
        expect(out).toHaveBeenCalled();
    });

    it('says nothing of a line to a client that broke', () => {
        logger.error('Socket destroyed due to error: Socket closed unexpectedly!');
        expect(serverErrors()).toEqual([]);
    });

    it('says nothing of what a scene wants, nor of the scene before', () => {
        logger.error('of the scene before');
        watchServerErrors();
        expectServerError(/^THE SAVE OF .* CANNOT BE READ/);
        logger.error('THE SAVE OF ann CANNOT BE READ: login refused');
        expect(serverErrors()).toEqual([]);
        expect(tellServerErrors).not.toThrow();
    });
});
