import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, relative } from 'path';
import { textHoles } from './text-holes';

describe('a text for players built from what may be missing', () => {
    it('is found: a field a row may lack, a search that may find none, and either with a !', () => {
        const folder = mkdtempSync(join(tmpdir(), 'runejs-text-holes-'));
        try {
            const file = join(folder, 'pockets.ts');
            writeFileSync(
                file,
                `declare const loot: { item: string; message?: string }[];
                declare const player: { sendMessage(text: string): void };
                declare const logger: { warn(text: string): void };
                const [found] = loot;
                player.sendMessage(\`You steal 30 \${found.message}s.\`);
                player.sendMessage(\`You steal \${loot.find(row => row.message)?.item}.\`);
                player.sendMessage(\`You steal \${found.message!}.\`);
                player.sendMessage(found.message!);
                player.sendMessage(\`You steal \${found.item}.\`);
                if (found.message) {
                    player.sendMessage(\`You steal \${found.message}.\`);
                }
                logger.warn(\`No words for \${found.message}\`);
                throw new Error(\`No words for \${found.message}\`);`,
            );
            const holes = textHoles([relative(process.cwd(), folder)], { files: [file], options: {} });
            expect(holes.map(hole => hole.match(/:(\d+) /)?.[1])).toEqual(['5', '6', '7', '8']);
        } finally {
            rmSync(folder, { recursive: true, force: true });
        }
    });

    it('is nowhere in what the game says', () => {
        expect(textHoles(['src/plugins/', 'src/engine/world/'])).toEqual([]);
    });
});
