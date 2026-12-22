import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import { typeErrorsIn } from './mods-typecheck';

describe("a remote mod's hooks", () => {
    let dir: string;

    const hook = (call: string): string => {
        const file = join(dir, 'kill-count.plugin.ts');
        writeFileSync(
            file,
            `import type { Player } from '@engine/world/actor/player/player';\nexport const leave = (player: Player): void => {\n    player.${call};\n};\n`,
        );
        return file;
    };

    beforeEach(() => {
        // Inside the checkout, as the fetched mods are, so that its packages are found
        dir = mkdtempSync(join(resolve(__dirname, '..', '..'), '.mods-typecheck-'));
    });

    afterEach(() => {
        rmSync(dir, { recursive: true });
    });

    it('pass when they use the engine as it is', () => {
        expect(typeErrorsIn([hook("sendMessage('Bye.')")])).toEqual([]);
    }, 60_000);

    it('fail when the engine has moved on, naming the file and the line', () => {
        const errors = typeErrorsIn([hook('sendMessage()')]);
        expect(errors).toHaveLength(1);
        expect(errors[0]).toMatch(/kill-count\.plugin\.ts:3: Expected 1-\d arguments, but got 0\.$/);
    }, 60_000);
});
