import { findItem } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * The Blue Moon Inn's bartender talks of a computer game called RuneScape, as the 2006 text has it (the OSRS
 * transcript's Historical section and Lost City 377's bartender.rs2), not OSRS's "online game called Old School
 * RuneScape", and sells a beer for two coins.
 */
describe("the Blue Moon Inn's bartender", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let bartender: Npc;
    const self = () => scene.world.findPlayer(scene.username)!;

    const talk = async (choices: string[]): Promise<string> => {
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        const seen = (await player.look(10)).entities.find(entity => entity.type === 'npc' && entity.index === bartender.worldIndex)!;
        await clickInView(player, time, seen.ref, 'Talk-to');
        const said = await talkThrough(player, time, choices);
        await time.advance(2);
        return said;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 74 });
        bartender = await scene.spawnNpc('rs:blue_moon_inn_bartender', { x: 3224, y: 3220 }, 'WEST');
        scene.placePlayer({
            at: { x: 3222, y: 3218 },
            skills: { hitpoints: 99 },
            inventory: [{ itemId: findItem('rs:coins')!.gameId, amount: 5 }],
        });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('calls the world a computer game called RuneScape', async () => {
        const said = await talk([
            'Can you recommend where an adventurer might make his fortune?',
            'Computer game? What are you talking about?',
        ]);
        expect(said).toContain('This world around us... is a computer game... called RuneScape.');
        expect(said).toContain("It's a sort of magic box thing, which can do all sorts of stuff.");
        expect(said).not.toContain('Old School RuneScape');
    });

    it('talks to a player who has walked up to him, not across the room', async () => {
        self().interfaceState.closeAllSlots();
        const { x, y, level } = bartender.position;
        self().teleport(new Position(x - 7, y, level));
        await time.advance(3);
        const seen = (await player.look(10)).entities.find(entity => entity.type === 'npc' && entity.index === bartender.worldIndex)!;
        await clickInView(player, time, seen.ref, 'Talk-to');
        for (let tick = 0; tick < 15 && !self().interfaceState.widgetOpen('chatbox'); tick++) {
            await time.advance(1);
        }
        expect(self().interfaceState.widgetOpen('chatbox')).toBe(true);
        expect(self().position.distanceBetween(bartender.position)).toBe(1);
    });

    it('sells a beer for two coins', async () => {
        await talk(['A glass of your finest ale please.']);
        expect(self().inventory.amount(findItem('rs:beer')!.gameId)).toBe(1);
        expect(self().inventory.amount(findItem('rs:coins')!.gameId)).toBe(3);
    });
});
