import { type EquipmentSlot, equipmentIndex } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import { startRegeneration } from '@plugins/combat/core/regeneration';
import { HEROES_ARMOUR, REFUSAL as ONLY_FOR_HEROES } from '@plugins/quests/dragon-slayer/armour';
import { DRAGON_WEAPONS, REFUSAL as ONLY_FROM_ZANARIS } from '@plugins/quests/lost-city/dragon-weapons';
import { NOT_THE_ARMOUR, NOT_THE_HELM, ARMOUR as TRIBES_ARMOUR, HELMS as TRIBES_HELMS } from '@plugins/quests/the-fremennik-trials/gear';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { quester } from './util/quester';

/**
 * What quests keep shut in the world outside them, for a player who has done none, and open to one who has, where no scene of the
 * quest's own or of the place holds it: the armour and weapons of Dragon Slayer, Lost City and The Fremennik Trials (Jagex's manual
 * of 2 November 2006, articles 1745, 1827, 1942, 1972 and 2152), the five wizards' way to the essence mine (1770, 1866), and Herblore (1936).
 */
describe('what quests open in the world outside them', () => {
    const WIZARDS: [npc: string, at: { x: number; y: number }][] = [
        ['rs:aubury', { x: 3253, y: 3401 }],
        ['rs:sedridor', { x: 3104, y: 9571 }],
        ['rs:wizard_distentor', { x: 2594, y: 3088 }],
        ['rs:wizard_cromperty', { x: 2683, y: 3324 }],
        ['rs:brimstail', { x: 2409, y: 9816 }],
    ];
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let q: ReturnType<typeof quester>;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1936, leaveOutNpcSpawns: [] });
        // At 99 in all that the quests below reward: a level gained is told of in the middle of something else
        const rewarded = ['strength', 'hitpoints', 'fishing', 'thieving', 'agility', 'crafting', 'fletching', 'woodcutting'] as const;
        const skills = Object.fromEntries(['attack', 'defence', 'ranged', 'magic', ...rewarded].map(skill => [skill, 99]));
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills });
        ({ player, time } = await scene.begin());
        q = quester(scene, player, time);
        await time.advance(2);
    }, 300_000);

    beforeEach(() => {
        q.me().inventory.clear();
    });

    afterAll(async () => {
        await scene.destroy();
    });

    describe.each([
        ['Dragon Slayer', 'rs:dragon_slayer', 'Wear', [...HEROES_ARMOUR], ONLY_FOR_HEROES],
        ['Lost City', 'rs:lost_city', 'Wield', [...DRAGON_WEAPONS], ONLY_FROM_ZANARIS],
        ['The Fremennik Trials, the helms', 'rs:the_fremennik_trials', 'Wear', [...TRIBES_HELMS], NOT_THE_HELM],
        ['The Fremennik Trials, the armour', 'rs:the_fremennik_trials', 'Wear', [...TRIBES_ARMOUR], NOT_THE_ARMOUR],
    ] as const)('%s', (_name, quest, option, kinds, refusal) => {
        /** Clicks it on, and gives what is said and whether it is worn. */
        const putsOn = async (key: string): Promise<[string[], boolean]> => {
            q.me().inventory.clear();
            q.give({ [key]: 1 });
            await time.advance(1);
            await q.clicksItem(key, option);
            const said = await q.told(3);
            return [said, q.me().isItemEquipped(gameId(key))];
        };

        it(`lets nobody ${option.toLowerCase()} its arms before it`, async () => {
            // Two of these are of one quest, which the first of them has done
            Object.assign(q.me().getQuest(quest), { progress: 0, complete: false });
            for (const key of kinds) {
                expect([key, ...(await putsOn(key))]).toEqual([key, refusal, false]);
            }
        }, 240_000);

        it('and everybody after it', async () => {
            q.me().setQuestProgress(quest, 'complete');
            await time.advance(3);
            q.me().interfaceState.closeAllSlots();
            await time.advance(1);
            for (const key of kinds) {
                expect([key, ...(await putsOn(key))]).toEqual([key, [], true]);
            }
        }, 240_000);
    });

    it.each(WIZARDS)(
        'Rune Mysteries: %s teleports nobody to the essence mine before it',
        async (wizard, at) => {
            await q.goTo(at);
            await clickInView(player, time, `npc:${q.near(wizard).worldIndex}`, 'Teleport');
            // They wander, some of them behind a table or a wall to be walked round
            const said: string[] = [];
            for (let tick = 0; tick < 25 && !said.length; tick++) {
                said.push(...(await q.told(1)));
            }
            expect(said).toEqual(['You need to have completed the Rune Mysteries Quest to use this feature.']);
            expect(q.me().position.distanceBetween(q.near(wizard).position)).toBeLessThan(8);
        },
        120_000,
    );

    it("Druidic Ritual: a herb is not cleaned before it, but with a mature Greenman's ale", async () => {
        q.give({ 'rs:grimy_guam': 1, 'rs:greenman_s_ale_m': 1 });
        await time.advance(1);
        await q.clicksItem('rs:grimy_guam', 'Identify');
        expect(await q.told(3)).toEqual(['You cannot identify this herb.', 'You need a higher Herblore level.']);
        // What is lent goes by one a minute, counted from the login: here from the pint on
        startRegeneration(q.me());
        await q.clicksItem('rs:greenman_s_ale_m', 'Drink');
        await time.advance(4);
        expect(q.me().skills.getLevel('herblore')).toBe(3);
        await q.clicksItem('rs:grimy_guam', 'Identify');
        await time.advance(3);
        expect([q.held('rs:grimy_guam'), q.held('rs:guam_leaf')]).toEqual([0, 1]);
    }, 120_000);

    it('takes nothing from whoever wears the gear of the tribe already: it stays on over a login, and comes off into the pack', async () => {
        const slots = { head: 'rs:berserker_helm', torso: 'rs:rock_shell_plate', legs: 'rs:skeletal_bottoms' };
        const pieces = Object.entries(slots) as [EquipmentSlot, string][];
        const worn = Object.values(slots);
        q.me().equipment.clear();
        q.me().inventory.clear();
        pieces.forEach(([slot, key]) => q.me().equipment.set(equipmentIndex(slot), { itemId: gameId(key), amount: 1 }));
        Object.assign(q.me().getQuest('rs:the_fremennik_trials'), { progress: 0, complete: false });
        await time.advance(2);
        await scene.relog(time);
        await time.advance(2);
        expect(worn.map(key => q.me().isItemEquipped(gameId(key)))).toEqual([true, true, true]);
        pieces.forEach(([slot]) => q.me().unequipItem(slot));
        await time.advance(2);
        expect(worn.map(key => [q.me().isItemEquipped(gameId(key)), q.held(key)])).toEqual(worn.map(() => [false, 1]));
        await q.clicksItem('rs:berserker_helm', 'Wear');
        expect(await q.told(3)).toEqual(NOT_THE_HELM);
        expect(q.held('rs:berserker_helm')).toBe(1);
    }, 240_000);
});
