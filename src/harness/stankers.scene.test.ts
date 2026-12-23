import { gameId } from '@engine/config/item-keys';
import * as rng from '@engine/util/rng';
import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/** Stankers and his poison chalice, each of its seven outcomes drunk by a player at 50 in everything. */
describe('Stankers', () => {
    const CHALICE = 'rs:poison_chalice';
    const SKILLS = ['attack', 'strength', 'defence', 'crafting', 'thieving', 'hitpoints'] as const;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let stankers: Npc;
    const self = () => scene.world.findPlayer(scene.username)!;
    const levels = () => SKILLS.map(skill => self().skills.getLevel(skill));

    const talk = async (choices: string[]): Promise<string> => {
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        const seen = (await player.look(10)).entities.find(entity => entity.type === 'npc' && entity.index === stankers.worldIndex)!;
        await clickInView(player, time, seen.ref, 'Talk-to');
        return talkThrough(player, time, choices, 80);
    };

    /** Drinks a chalice at 50 in everything and `hitpoints` left, with its chance falling on `roll` of 32. */
    const drinkOn = async (roll: number, hitpoints = 30): Promise<{ levels: number[]; said: string; left: (number | null)[] }> => {
        SKILLS.forEach(skill => self().skills.setLevel(skill, 50));
        self().skills.hitpoints.level = hitpoints;
        // No hitpoint or stat comes back of itself meanwhile
        Object.assign(self().metadata.regeneration!, { hitpointsRun: -1, statsRun: -1, boostsRun: -1 });
        self().inventory.clear();
        self().giveItem(CHALICE);
        await player.openTab(3);
        await time.advance(4);
        const real = rng.randomBetween;
        const chance = jest.spyOn(rng, 'randomBetween').mockImplementation((from, to) => (from === 1 && to === 32 ? roll : real(from, to)));
        const messages = jest.spyOn(self().outgoingPackets, 'chatboxMessage');
        try {
            await player.click('item:0', 'Drink');
            await time.advance(2);
            return {
                levels: levels(),
                said: messages.mock.calls.map(([text]) => text).join(' '),
                left: self()
                    .inventory.items.filter(Boolean)
                    .map(item => item!.itemId),
            };
        } finally {
            chance.mockRestore();
            messages.mockRestore();
        }
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 71 });
        stankers = await scene.spawnNpc('rs:stankers', { x: 3224, y: 3218 }, 'WEST');
        scene.placePlayer({
            at: { x: 3222, y: 3218 },
            skills: { attack: 50, strength: 50, defence: 50, crafting: 50, thieving: 50, hitpoints: 50 },
        });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('talks of his trucks, and gives a chalice to whoever wants one', async () => {
        expect(await talk(['Are these your trucks?'])).toContain("I'll move it down to my depot over the river.");
        await talk(['Hello Mr. Stankers.', 'No thank you.']);
        expect(self().inventory.has(gameId(CHALICE))).toBe(false);
        expect(await talk(['Hello Mr. Stankers.', "What's a poison chalice?", 'Yes please.'])).toContain("I haven't tried it myself.");
        await time.advance(1);
        expect(self().inventory.amount(gameId(CHALICE))).toBe(1);
    });

    it.each([
        [1, 'You feel a lot better.', [50, 50, 50, 50, 51, 43]],
        [10, 'You feel a little strange.', [49, 49, 49, 51, 50, 30]],
        [18, 'It has a slight taste of apricot.', [50, 50, 50, 50, 50, 30]],
        [25, 'It heals some health.', [50, 50, 50, 50, 50, 36]],
        [29, 'That tasted a bit dodgy.  You feel a bit ill.', [50, 50, 50, 50, 50, 26]],
        [31, 'That tasted very dodgy. You feel very ill.', [48, 48, 48, 50, 50, 11]],
        [32, 'Wow! That was amazing! You feel really invigorated.', [54, 54, 54, 50, 50, 49]],
    ])('on %i: %s', async (roll, line, after) => {
        const drunk = await drinkOn(roll);
        expect(drunk.said).toContain('You drink the strange green liquid.');
        expect(drunk.said).toContain(line);
        expect(drunk.levels).toEqual(after);
        expect(drunk.left).toEqual([gameId('rs:cocktail_glass')]);
    });

    it('never kills: the worst of it leaves two hitpoints', async () => {
        expect((await drinkOn(31, 3)).levels[5]).toBe(2);
        expect((await drinkOn(29, 2)).levels[5]).toBe(2);
    });
});
