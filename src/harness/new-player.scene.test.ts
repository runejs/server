import { readFileSync } from 'fs';
import { findItem } from '@engine/config/config-handler';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * A brand-new account, logging in through the client with no save, starts where data/config/new-player.json says
 * and with what it lists: for the dynamic quests demo, Seers' Village bank with a stocked bank.
 */
describe('a new player', () => {
    const config = JSON.parse(readFileSync('data/config/new-player.json', 'utf8'));

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const self = () => scene.world.findPlayer(scene.username)!;
    const id = (key: string) => findItem(key)!.gameId;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 5 });
        scene.placePlayer({ newPlayer: true });
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
        await time.advance(2);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('starts at the configured place, on a tile it can walk from', async () => {
        const at = self().position;
        expect({ x: at.x, y: at.y }).toEqual({ x: config.position.x, y: config.position.y });
        expect((await player.map(4)).reachableTiles).toBeGreaterThan(20);
    });

    it('carries and wears the configured items, and has the configured bank and skills', () => {
        expect(self().inventory.amount(id('rs:coins'))).toBe(250);
        expect(self().inventory.amount(id('rs:lobster'))).toBe(4);
        expect(self().equipment.items[3]?.itemId).toBe(id('rs:iron_scimitar'));
        expect(self().bank.amount(id('rs:steel_platebody'))).toBe(1);
        expect(self().bank.amount(2428)).toBe(3);
        // Three levels above what the kit's gear needs: mithril (20 attack and defence), rune thrownaxes (40 ranged);
        // strength, hitpoints and magic as the config sets them.
        const levels = Object.fromEntries(
            (['attack', 'strength', 'defence', 'hitpoints', 'ranged', 'magic'] as const).map(skill => [
                skill,
                self().skills.getLevel(skill),
            ]),
        );
        expect(levels).toEqual({ attack: 23, strength: 23, defence: 23, hitpoints: 23, ranged: 43, magic: 16 });
    });

    it('is not handed anything the quest gives out', () => {
        const carried = [...self().inventory.items, ...self().bank.items, ...self().equipment.items];
        for (const key of ['rs:holy_grail', 'rs:jug', 'rs:bowl', 'rs:steel_med_helm']) {
            expect(carried.some(item => item?.itemId === id(key))).toBe(false);
        }
    });

    it('sees its own inventory in the client', async () => {
        const look = await player.look(1);
        expect(look.inventory.map(item => item.id)).toEqual(expect.arrayContaining([id('rs:coins'), id('rs:lobster')]));
    });
});
