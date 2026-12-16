import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { buildModHooks } from './mods-build';

/** Needs the server built (`npm run build`): a compiled hook loads the compiled engine. */
const describeWithDist = existsSync(resolve('dist', 'engine', 'mods', 'manifest.js')) ? describe : describe.skip;

describeWithDist("building a mod's hooks", () => {
    it('compiles them beside the compiled engine, whose modules they then load', () => {
        const mods = mkdtempSync(join(tmpdir(), 'runejs-mods-build-'));
        const dist = resolve('dist');
        const output = join(dist, 'mods', 'build_probe', 'hooks', 'probe.plugin.js');
        try {
            mkdirSync(join(mods, 'build_probe', 'hooks'), { recursive: true });
            writeFileSync(
                join(mods, 'build_probe', 'hooks', 'probe.plugin.ts'),
                "import { satisfies } from '@engine/mods/version';\nexport default { pluginId: 'build_probe:probe', ok: satisfies('1.2.3', '^1.0.0') };\n",
            );
            expect(buildModHooks(mods, dist)).toEqual([output]);
            const plugin = jest.requireActual(output);
            expect(plugin.default).toEqual({ pluginId: 'build_probe:probe', ok: true });
        } finally {
            rmSync(mods, { recursive: true, force: true });
            rmSync(join(dist, 'mods', 'build_probe'), { recursive: true, force: true });
        }
    });
});
