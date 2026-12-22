import { mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

/**
 * One temporary folder for the whole run, in which every test's own ones are made (`os.tmpdir()` asks these), and which
 * jest.temp-teardown.ts removes with all that is in it.
 */
export default (): void => {
    const folder = mkdtempSync(join(tmpdir(), 'runejs-jest-'));
    process.env.RUNEJS_JEST_TEMP = folder;
    for (const name of ['TMPDIR', 'TEMP', 'TMP']) {
        process.env[name] = folder;
    }
};
