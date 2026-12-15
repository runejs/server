import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { findItem, useDynamicItems } from '@engine/config/config-handler';
import { PROVISIONAL_ITEM_IDS } from '@engine/config/dynamic-items';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Item ids run past 32767: quest items from 30000, items in a staged beat from 60000. Every inbound packet must read
 * them as the client sent them; the examine packet and one item option read a signed short until phase 6. A staged
 * (provisional) quest item, through every action a player has on it, in a client that can show it.
 */
describe('an item with an id above 32767', () => {
    const SEED = 17;
    const AT = { x: 3222, y: 3218 };
    const CUP = {
        key: 'dq:harness/staged_cup',
        clone: 'rs:bowl',
        name: 'A staged cup',
        examine: 'Written into a beat nobody has merged yet.',
        options: ['Admire', null, null, null, 'Drop'],
    };

    let ledgerDir: string;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let id: number;

    const chat = async (): Promise<string[]> => (await player.look()).chat.map(line => line.text);

    beforeAll(async () => {
        ledgerDir = mkdtempSync(join(tmpdir(), 'runejs-items-'));
        scene = await Scene.create({ seed: SEED });
        id = useDynamicItems(join(ledgerDir, 'ids.json')).declare(CUP, false).item!.gameId;
        scene.placePlayer({ at: AT, inventory: [id] });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
        rmSync(ledgerDir, { recursive: true, force: true });
    });

    it('is one, given to the player', () => {
        expect(id).toBeGreaterThanOrEqual(PROVISIONAL_ITEM_IDS.first);
        expect(findItem(CUP.key)?.gameId).toBe(id);
    });

    it('is drawn, named and offered with its own options', async () => {
        expect((await player.look()).inventory.map(item => [item.id, item.name])).toEqual([[id, 'A staged cup']]);
        expect((await player.menuFor('item:0')).options).toEqual(expect.arrayContaining(['Admire', 'Drop', 'Examine']));
    });

    it('is examined with its own text', async () => {
        await player.click('item:0', 'Examine');
        let shown: string[] = [];
        for (let tick = 0; tick < 5 && !shown.includes(CUP.examine); tick++) {
            await time.advance(1);
            shown = await chat();
        }
        expect(shown).toContain(CUP.examine);
    });

    it('reaches the server as itself when an option is chosen', async () => {
        const seen: number[] = [];
        const self = scene.world.findPlayer(scene.username)!;
        const pipeline = jest.spyOn(self.actionPipeline, 'call').mockImplementation((action: string, ...args: unknown[]) => {
            if (action === 'item_interaction') {
                seen.push(args[1] as number);
            }
            return Promise.resolve() as never;
        });
        await player.click('item:0', 'Admire');
        await time.advance(1);
        pipeline.mockRestore();
        expect(seen).toEqual([id]);
    });

    it('is dropped, named on the floor, and picked up again', async () => {
        await player.click('item:0', 'Drop');
        await time.advance(2);
        const floor = (await player.look()).groundItems.find(item => item.id === id);
        expect(floor?.name).toBe('A staged cup');
        await player.click(floor!.ref, 'Take');
        await time.advance(4);
        expect((await player.look()).inventory.map(item => item.id)).toEqual([id]);
    });
});
