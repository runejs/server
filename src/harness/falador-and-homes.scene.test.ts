import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/** A crowd about the player, small enough for each to be in the mouse's reach. */
const crowd = (seed: number, spawns: Record<string, string>) => {
    const TILES = [
        [3219, 3220],
        [3225, 3220],
        [3219, 3216],
        [3225, 3216],
        [3220, 3222],
        [3224, 3222],
    ];
    const npcs: Record<string, Npc> = {};
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed });
        for (const [k, [name, key]] of Object.entries(spawns).entries()) {
            const [x, y] = TILES[k];
            npcs[name] = await scene.spawnNpc(key, { x, y }, 'SOUTH');
        }
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    const self = () => scene.world.findPlayer(scene.username)!;
    return {
        npcs,
        coins: (): number => self().inventory.amount(gameId('rs:coins')),
        screen: async (widget: number): Promise<string> => {
            for (let tick = 0; tick < 8 && (await player.look(0)).interfaces.screen !== widget; tick++) {
                await time.advance(1);
            }
            return ((await player.interfaces()).widgets.screen ?? []).map(({ text }) => text ?? '').join(' ');
        },
        talkTo: async (npc: Npc, choices: string[] = []): Promise<string> => {
            self().interfaceState.closeAllSlots();
            await time.advance(1);
            const seen = (await player.look(12)).entities.find(entity => entity.type === 'npc' && entity.index === npc.worldIndex)!;
            await clickInView(player, time, seen.ref, 'Talk-to');
            return talkThrough(player, time, choices, 120);
        },
    };
};

/** Falador's workmen, the Rising Sun's drunk, the Mining Guild's dwarf and Rimmington's couple. */
describe('people of Falador and Rimmington', () => {
    const { npcs, coins, talkTo } = crowd(126, {
        workman: 'rs:workman',
        apprentice: 'rs:apprentice_workman',
        drunk: 'rs:drunken_man',
        dwarf: 'rs:dwarf:3294',
        anja: 'rs:anja',
        hengel: 'rs:hengel',
    });

    it('has the workman shout at his apprentice', async () => {
        expect(await talkTo(npcs.workman)).toContain("I've got one lousy apprentice already");
        const said = await talkTo(npcs.apprentice);
        expect(said).toContain('stop gabbing and get that chair finished!');
        expect(said).toContain('Apprentice workman');
    });

    it('has the drunk see two, and the dwarf praise the guild', async () => {
        expect(await talkTo(npcs.drunk)).toContain('... giant hairy cabbages...');
        expect(await talkTo(npcs.dwarf, ["No thanks, I'm fine."])).toContain('Welcome to the Mining Guild.');
    });

    it('has Anja give a beggar a coin or three, and Hengel nothing', async () => {
        const beg = ["I was hoping you'd give me some free stuff."];
        expect(await talkTo(npcs.anja, beg)).toContain('Oh, alright. Here you go.');
        const given = coins();
        expect(given).toBeGreaterThanOrEqual(1);
        expect(given).toBeLessThanOrEqual(3);
        expect(await talkTo(npcs.hengel, beg)).toContain('Meanie!');
        expect(coins()).toBe(given);
    });

    it('has them both scream at a threat to either', async () => {
        const [anja, hengel] = [jest.spyOn(npcs.anja, 'say'), jest.spyOn(npcs.hengel, 'say')];
        await talkTo(npcs.hengel, ["I've come to kill you."]);
        expect(hengel).toHaveBeenCalledWith('Aaaarrgh!');
        expect(anja).toHaveBeenCalledWith('Eeeek!');
        anja.mockRestore();
        hengel.mockRestore();
    });
});

/** The Barbarian Village's Hunding and two from Nardah, and Varrock's fancy dress shop. */
describe('people of the Barbarian Village, and fancy dress', () => {
    const SHOP = 300;
    const { npcs, talkTo, screen } = crowd(127, {
        hunding: 'rs:hunding',
        garai: 'rs:garai',
        nkuku: 'rs:nkuku',
        owner: 'rs:fancy_dress_shop_owner',
    });

    it('has Hunding tell of his tribe, or send a bored player to Gunthor', async () => {
        const told = await talkTo(npcs.hunding, ["I'm exploring.", 'Tell me about your tribe.']);
        expect(told).toContain('There, I have said enough.');
        expect(await talkTo(npcs.hunding, ['Nothing much.'])).toContain('Our finest warrior, Gunthor the Brave');
    });

    it('has the two from Nardah return a greeting', async () => {
        expect(await talkTo(npcs.garai)).toContain('And a good day to you too.');
        expect(await talkTo(npcs.nkuku)).toContain('May Saradomin be with you.');
    });

    it('opens the fancy dress shop to one who would peruse', async () => {
        expect(await talkTo(npcs.owner, ["Okay, lets see what you've got then."])).toContain('a lot of fancy dress parties.');
        expect(await screen(SHOP)).toMatch(/fancy/i);
    });
});
