import { existsSync } from 'fs';
import { bootHarnessWorld } from './server/harness-world';

/** A harness world's temporary folder (its config and saves, the client's settings) goes when the world is closed. */
describe("a harness world's folder", () => {
    const keep = process.env.RUNEJS_HARNESS_KEEP;

    afterEach(() => {
        if (keep === undefined) {
            delete process.env.RUNEJS_HARNESS_KEEP;
        } else {
            process.env.RUNEJS_HARNESS_KEEP = keep;
        }
    });

    it('is there while the world is, and gone once it is closed', async () => {
        delete process.env.RUNEJS_HARNESS_KEEP;
        const { workDir, close } = await bootHarnessWorld({ seed: 1 });
        const whileOpen = existsSync(workDir);
        await close();
        expect([whileOpen, existsSync(workDir)]).toEqual([true, false]);
    }, 240_000);
});
