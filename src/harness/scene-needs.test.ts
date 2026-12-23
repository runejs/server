import { MISSING, allSkipped, describeNeeding, followClient } from './scene-needs';

describe('what a scene needs', () => {
    it("has the clients with a feature follow the harness's own, unless named themselves", () => {
        const env = { RUNEJS_CLIENT_DIR: '/client', RUNEJS_MUSIC_CLIENT_DIR: '/music' } as NodeJS.ProcessEnv;
        followClient(env);
        expect(env).toEqual({
            RUNEJS_CLIENT_DIR: '/client',
            RUNEJS_MUSIC_CLIENT_DIR: '/music',
            RUNEJS_DEFINITIONS_CLIENT_DIR: '/client',
            RUNEJS_PROJECTILE_CLIENT_DIR: '/client',
            RUNEJS_BLIT_TRACE_CLIENT_DIR: '/client',
            RUNEJS_SOUNDBANK_CLIENT_DIR: '/client',
        });
        const none = {} as NodeJS.ProcessEnv;
        followClient(none);
        expect(none).toEqual({});
    });

    it('skips scenes whose variable is not set, and notes which', () => {
        const noted = globalThis as unknown as Record<string, string[] | undefined>;
        const before = noted[MISSING];
        try {
            delete noted[MISSING];
            process.env.RUNEJS_TEST_IS_SET = 'yes';
            expect(describeNeeding('RUNEJS_TEST_IS_SET')).toBe(describe);
            expect(noted[MISSING]).toBeUndefined();
            expect(describeNeeding('RUNEJS_TEST_IS_SET', 'RUNEJS_TEST_IS_NOT')).toBe(describe.skip);
            expect(noted[MISSING]).toEqual(['RUNEJS_TEST_IS_NOT']);
        } finally {
            delete process.env.RUNEJS_TEST_IS_SET;
            noted[MISSING] = before;
        }
    });

    it('fails a file whose tests were all skipped, naming what it wants, unless that is allowed', () => {
        const wants = { missing: ['RUNEJS_SOUNDBANK_FILE'], env: {} as NodeJS.ProcessEnv };
        expect(allSkipped({ ran: 0, skipped: 3 }, wants)).toContain('It wants RUNEJS_SOUNDBANK_FILE.');
        expect(allSkipped({ ran: 0, skipped: 3 }, { missing: [], env: {} as NodeJS.ProcessEnv })).toContain("this file's 3 tests ran");
        expect(allSkipped({ ran: 0, skipped: 3 }, { ...wants, env: { RUNEJS_ALLOW_SKIPPED: '1' } as NodeJS.ProcessEnv })).toBeNull();
        // Skipped in part, or with nothing in it at all, is jest's to judge
        expect(allSkipped({ ran: 1, skipped: 3 }, wants)).toBeNull();
        expect(allSkipped({ ran: 0, skipped: 0 }, wants)).toBeNull();
    });
});
