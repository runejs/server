import { rmSync } from 'fs';

/** Removes the run's temporary folder (jest.temp-setup.ts), unless RUNEJS_HARNESS_KEEP=1 asks for it to be left for inspection. */
export default (): void => {
    const folder = process.env.RUNEJS_JEST_TEMP;
    if (folder && process.env.RUNEJS_HARNESS_KEEP !== '1') {
        rmSync(folder, { recursive: true, force: true, maxRetries: 3 });
    }
};
