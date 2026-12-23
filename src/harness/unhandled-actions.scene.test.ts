import type { UnhandledEntry } from '@engine/action/unhandled';
import { handleAdminRequest } from '@server/admin/admin-server';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { SILENT_NPC, expectSilent } from './util/silent-npc';

const INVENTORY_TAB = 3;
const BUCKET = 1925;

/**
 * What nothing in the server handles: the player gets the game's own answer, not a debug line, and the catalogue
 * the builder reads records what was tried, on what, with what.
 */
describe('unhandled actions', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let robert: string;
    let chat: string[] = [];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 37 });
        scene.placePlayer({ at: { x: 3222, y: 3218 }, inventory: [BUCKET] });
        expectSilent();
        const spawned = await scene.spawnNpc(SILENT_NPC, { x: 3224, y: 3218 });
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
        robert = `npc:${spawned.worldIndex}`;

        await player.click(robert, 'Talk-to');
        await time.advance(4);
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click('item:0', 'Use');
        await time.advance(1);
        const use = (await player.menuFor(robert)).menu.find(row => row.option.startsWith('Use'));
        await player.click(robert, use!.option);
        await time.advance(4);
        chat = (await player.look()).chat.map(line => line.text);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('answers the player the way the game does, with no debug line', () => {
        // Talk-to with no script and the bucket used on him: both the game's own answer for an option with no script
        expect(chat.filter(line => line === 'Nothing interesting happens.')).toHaveLength(2);
        expect(chat.some(line => line.includes('not interested in talking'))).toBe(false);
        expect(chat.some(line => line.startsWith('Unhandled'))).toBe(false);
    });

    it('catalogues what was tried, on what and with what, for the builder', async () => {
        const catalogue = (await handleAdminRequest({ op: 'unhandled_actions' })) as UnhandledEntry[];
        expect(catalogue).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ kind: 'npc', target: SILENT_NPC, option: 'talk-to', count: 1, players: [scene.username] }),
                expect.objectContaining({ kind: 'item_on_npc', target: SILENT_NPC, used: 'rs:bucket', players: [scene.username] }),
            ]),
        );
    });
});
