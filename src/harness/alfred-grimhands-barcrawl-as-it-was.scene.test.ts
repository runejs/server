import type { SkillName } from '@engine/world/actor/skills';
import { setHitpoints } from '@plugins/combat/core/combat-state';
import { restoreStats } from '@plugins/combat/core/effects';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { quester } from './util/quester';

/**
 * The barcrawl by what the RuneScape wiki had of it on 20 September 2006, 21 May and 30 June 2007, where its own scene does not: the gate for one
 * who has not begun, a card that is lost, and the ten bars in another order, each at its own price and with its own harm.
 */
describe('the barcrawl as it was', () => {
    const QUEST = 'rs:alfred_grimhands_barcrawl';
    const GUARD = 'rs:barbarian_guard:384';
    const CARD = 'rs:barcrawl_card';
    const GATE = { id: 2115, x: 2545, y: 3570 };
    const BY_THE_GATE = { x: 2543, y: 3570 };
    /** The hitpoints at which 3, 5 and 20 or 25 in a hundred come to what that page tells of. */
    const HITPOINTS = 40;
    /** From the last on the card to the first: who, where, the price, and what it may cost in hitpoints. */
    const BARS: [bar: string, npc: string, at: { x: number; y: number; level?: number }, price: number, hurts: [number, number]][] = [
        ['rustyAnchor', 'rs:rusty_anchor_bartender', { x: 3045, y: 3257 }, 8, [0, 0]],
        ['risingSun', 'rs:emily', { x: 2954, y: 3373 }, 70, [2, 2]],
        ['karamjaSpirits', 'rs:zambo', { x: 2925, y: 3143 }, 7, [0, 0]],
        ['jollyBoar', 'rs:bartender', { x: 3277, y: 3488 }, 10, [0, 0]],
        ['forestersArms', 'rs:bartender:737', { x: 2690, y: 3493 }, 18, [0, 0]],
        ['flyingHorse', 'rs:bartender:738', { x: 2575, y: 3320 }, 8, [8, 10]],
        ['dragonInn', 'rs:bartender:739', { x: 2556, y: 3078 }, 12, [0, 0]],
        ['deadMansChest', 'rs:bartender:735', { x: 2797, y: 3155 }, 15, [0, 0]],
        ['blurberry', 'rs:blurberry', { x: 2480, y: 3490, level: 1 }, 10, [1, 3]],
        ['blueMoon', 'rs:blue_moon_inn_bartender', { x: 3226, y: 3399 }, 50, [1, 1]],
    ];
    /**
     * What each lowers besides: the OSRS wiki's ten, of which that page has seven the same. It differs at three: no Magic at the Jolly Boar, no
     * Fishing at the Rising Sun, and Ranged and Fishing at the Blue Moon with no Strength.
     */
    const LOWERS: Record<string, SkillName[]> = {
        rustyAnchor: [],
        risingSun: ['attack', 'defence', 'ranged', 'fishing'],
        karamjaSpirits: [],
        jollyBoar: ['attack', 'defence', 'magic', 'crafting', 'mining'],
        forestersArms: ['attack', 'defence', 'woodcutting', 'fletching', 'firemaking'],
        flyingHorse: [],
        dragonInn: ['attack', 'defence'],
        deadMansChest: ['attack', 'defence', 'prayer', 'cooking', 'herblore'],
        blurberry: [],
        blueMoon: ['attack', 'defence', 'strength', 'smithing'],
    };
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let q: ReturnType<typeof quester>;
    const signed = (): string[] => q.me().getQuest(QUEST).metadata.signed ?? [];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1900, leaveOutNpcSpawns: [] });
        // At 40 all that a drink may lower: one level lost of a few would soon be back
        const drained = Object.fromEntries([...new Set(Object.values(LOWERS).flat())].map(skill => [skill, 40]));
        scene.placePlayer({ at: BY_THE_GATE, skills: { ...drained, hitpoints: HITPOINTS } });
        ({ player, time } = await scene.begin());
        q = quester(scene, player, time);
        await time.advance(2);
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('1: nobody comes in without it', async () => {
        await q.clicks(GATE.id, GATE, 'Open');
        await time.advance(10);
        expect(q.me().position.x).toBeLessThanOrEqual(GATE.x);
    }, 180_000);

    it('3 to 6: the ten bars in any order, each at its price, with its harm, and its line on the card', async () => {
        await q.goTo(BY_THE_GATE);
        await q.talksTo(GUARD, ['I want to come through this gate.', 'Looks can be deceiving, I am in fact a barbarian.']);
        expect(q.held(CARD)).toBe(1);
        const wrong: string[] = [];
        for (const [bar, npc, at, price, [least, most]] of BARS) {
            q.me().inventory.clear();
            q.give({ [CARD]: 1, 'rs:coins': 100 });
            restoreStats(q.me());
            setHitpoints(q.me(), HITPOINTS);
            const before = q.me().skills.values.map(({ level }) => level);
            await q.goTo(at);
            await q.uses(CARD, `npc:${q.near(npc).worldIndex}`);
            await talkThrough(player, time, [], 60);
            await q.until(() => signed().includes(bar) && !q.me().delayManager.isDelayed(), 40);
            await time.advance(2);
            const hurt = HITPOINTS - q.me().skills.hitpoints.level;
            const { skills } = q.me();
            const lowered = before.flatMap((level, id) =>
                id !== skills.getSkillId('hitpoints') && skills.values[id].level < level ? [id] : [],
            );
            if (`${lowered}` !== `${LOWERS[bar].map(skill => skills.getSkillId(skill)).sort((one, other) => one - other)}`) {
                wrong.push(`${bar}: lowers skills ${lowered}`);
            }
            if (!signed().includes(bar) || q.held('rs:coins') !== 100 - price || hurt < least || hurt > most) {
                wrong.push(
                    `${bar}: ${signed().includes(bar) ? 'signed' : 'not signed'}, ${100 - q.held('rs:coins')} coins, ${hurt} hitpoints`,
                );
            }
            q.me().interfaceState.closeAllSlots();
        }
        expect(wrong).toEqual([]);
        expect(signed()).toHaveLength(10);
    }, 900_000);

    it('7: a card that is lost is begun all over again', async () => {
        q.me().inventory.clear();
        await q.goTo(BY_THE_GATE);
        expect(await q.talksTo(GUARD)).toContain("You're gonna have to start all over now.");
        expect([q.held(CARD), signed()]).toEqual([1, []]);
        await q.clicks(GATE.id, GATE, 'Open');
        await time.advance(10);
        expect(q.me().position.x).toBeLessThanOrEqual(GATE.x);
    }, 180_000);
});
