import { ActionPipeline } from '@engine/action/action-pipeline';
import type { CombatHitAction } from '@engine/action/pipe/combat-hit.action';
import { gameId } from '@engine/config/item-keys';
import * as rng from '@engine/util/rng';
import { getVarbitMorphIndex } from '@engine/util/varbits';
import { FULL_RUN_ENERGY } from '@engine/world/actor/player/player';
import type { SkillName } from '@engine/world/actor/skills';
import { Position } from '@engine/world/position';
import { hitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { DEFENCE_POSTER_WINDOW, SHOTS, defenceOf } from '@plugins/minigames/warriors-guild/catapult';
import { kegsOf } from '@plugins/minigames/warriors-guild/kegs';
import { kegTokens, tokensEarned } from '@plugins/minigames/warriors-guild/tokens';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { dialogueLine, talkUntil } from './talk';
import type { Lockstep } from './time';
import { quester } from './util/quester';

/**
 * The games of the Warriors' Guild's first floor (Jagex's manual, article 2626): the catapult on its recorded clock (OSRS 2262), the shot
 * put by the OSRS wiki's calculator, and Jimmy's kegs.
 */
describe("the Warriors' Guild's first floor", () => {
    const SHIELD = 'rs:defensive_shield';
    const TARGET = { x: 2842, y: 3545, level: 1 };
    const BESIDE_IT = { x: 2842, y: 3543, level: 1 };
    const ROUND_IT = { x: 2844, y: 3547 };
    const LANE = { x: 2861, y: 3553, level: 1 };
    const STORE_ROOM = { x: 2870, y: 3540, level: 1 };
    const SHIELD_WINDOW = 411;
    const ROWS = { stab: 9, blunt: 10, slash: 11, magic: 12 };
    const KEGS: [id: number, varbit: number, at: { x: number; y: number }][] = [
        [15673, 2252, { x: 2870, y: 3542 }],
        [15670, 2254, { x: 2871, y: 3536 }],
        [15669, 2253, { x: 2867, y: 3536 }],
        [15672, 2256, { x: 2866, y: 3539 }],
        [15671, 2255, { x: 2877, y: 3540 }],
    ];
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let q: ReturnType<typeof quester>;

    const exp = (skill: SkillName): number => q.me().skills[skill].exp;
    const at = (): [number, number] => [q.me().position.x, q.me().position.y];
    const loaded = (): number | undefined =>
        q.me().instance.getTileModifications(new Position(2840, 3552, 1)).mods.spawnedObjects[0]?.objectId;
    const inFlight = () => SHOTS.find(shot => shot.loaded === loaded());
    /** The next shot, as it goes off. */
    const nextShot = async () => {
        await q.until(() => loaded() === undefined, 10);
        await q.until(() => loaded() !== undefined, 10);
        return inFlight()!;
    };
    const box = async (): Promise<string> => {
        const { widgets } = await player.interfaces();
        return [...(widgets.dialogue ?? []), ...(widgets.chatbox ?? [])]
            .map(({ text }) => text ?? '')
            .join(' ')
            .replace(/<br>|\s+/g, ' ');
    };
    /** Chooses a line of the menu that comes up. */
    const picks = async (line: string): Promise<void> => {
        await talkUntil(player, time, interfaces => dialogueLine(interfaces, line) !== undefined, [], 15);
        await player.click(dialogueLine(await player.interfaces(), line)!.ref);
    };
    const lines = (seen: Observation[]): string[] =>
        seen.filter(({ type }) => type === 'message.ReceiveChatboxMessage').map(({ message }) => String(message));
    const bare = (): void => {
        q.me().equipment.clear();
        q.me().equipmentChanged();
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 8856, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: BESIDE_IT, skills: { attack: 99, strength: 99, defence: 50, hitpoints: 99 } });
        ({ player, time } = await scene.begin());
        q = quester(scene, player, time);
        await time.advance(3);
    }, 300_000);

    beforeEach(() => {
        q.me().interfaceState.closeAllSlots();
        q.me().inventory.clear();
        bare();
        q.me().setRunEnergy(FULL_RUN_ENERGY);
        setHitpoints(q.me(), 99);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('has the catapult shoot every eight ticks, and stand empty for two of them', async () => {
        await q.goTo(BESIDE_IT);
        await nextShot();
        const full: boolean[] = [];
        const seen: Observation[] = [];
        for (let tick = 0; tick < 40; tick++) {
            full.push(loaded() !== undefined);
            seen.push(...(await time.advance(1)).observations);
        }
        expect(full.map(Number).join('')).toBe('11111100'.repeat(5));
        const flies = seen.filter(({ type }) => type === 'message.CreateProjectile').map(({ tick }) => tick);
        expect(flies.length).toBeGreaterThanOrEqual(4);
        expect(new Set(flies.slice(1).map((tick, i) => tick - flies[i]))).toEqual(new Set([8]));
    }, 180_000);

    it('has whoever stands there without the shield jump clear, and Gamfred tell them off', async () => {
        await q.goTo(BESIDE_IT);
        await nextShot();
        await player.clickTile(TARGET.x, TARGET.y);
        await q.until(() => at()[1] === TARGET.y, 6);
        const seen = await q.until(() => at()[1] !== TARGET.y, 10);
        expect(at()).toEqual([2843, 3546]);
        expect(lines(seen)).toContain('You dodge out of the way of the missile.');
        expect(await box()).toContain("Watch out! You'll need to equip the shield as soon as you're on the target spot");
        // Nobody can walk to where they land, but off it (recorded)
        await player.clickTile(ROUND_IT.x, ROUND_IT.y);
        await q.until(() => at()[1] === ROUND_IT.y, 6);
        expect(at()).toEqual([ROUND_IT.x, ROUND_IT.y]);
    }, 180_000);

    it('lets the shield be put on nowhere but on the target, and with a free sword hand', async () => {
        await q.goTo(BESIDE_IT);
        q.give({ [SHIELD]: 1 });
        await q.clicksItem(SHIELD, 'Wield');
        expect(await q.told(2)).toContain("You may not equip this shield outside the target area in the Warriors' Guild.");
        q.me().equipment.set(3, { itemId: gameId('rs:rune_scimitar'), amount: 1 });
        await nextShot();
        await q.goTo(TARGET);
        await q.clicksItem(SHIELD, 'Wield');
        expect(await q.told(2)).toContain('You will need to make sure your sword hand is free to equip this shield.');
        expect(q.me().isItemEquipped(gameId(SHIELD))).toBe(false);
    }, 180_000);

    it('has each of the four shots parried by its own defence and by no other', async () => {
        const parried = new Set<string>();
        const failed = new Set<string>();
        await q.goTo(BESIDE_IT);
        q.give({ [SHIELD]: 1 });
        await nextShot();
        await q.goTo(TARGET);
        await q.clicksItem(SHIELD, 'Wield');
        await q.until(() => q.me().isItemEquipped(gameId(SHIELD)), 4);
        expect(q.held(SHIELD)).toBe(0);
        // What a shot does to them, by the blow: a hitpoint may come back by itself in the same ticks
        const blows: number[] = [];
        const unwatch = ActionPipeline.observe((type, [action]) => {
            const { hit, target } = (type === 'combat_hit' ? action : {}) as Partial<CombatHitAction>;
            if (hit && target === q.me()) {
                blows.push(hit.damage);
            }
        });
        for (let shots = 0; shots < 80 && parried.size + failed.size < SHOTS.length * 2; shots++) {
            const shot = await nextShot();
            const right = !parried.has(shot.name);
            const by = right ? shot.by : SHOTS.find(other => other.by !== shot.by)!.by;
            await player.openTab(4);
            await time.advance(1);
            await player.click(`widget:${(SHIELD_WINDOW << 16) | ROWS[by]}`);
            await q.until(() => defenceOf(q.me()) === by, 3);
            const before = { exp: exp('defence'), tokens: tokensEarned(q.me()) };
            blows.splice(0);
            const said = lines(await q.until(() => loaded() === undefined, 8)).concat(await q.told(3));
            const what = `${shot.name} by ${by}`;
            if (right) {
                expect([what, said.some(line => line === `You successfully defend against the ${shot.name}.`)]).toEqual([what, true]);
                expect([exp('defence') - before.exp, tokensEarned(q.me()) - before.tokens, blows]).toEqual([10, 1, []]);
                parried.add(shot.name);
            } else {
                expect([what, said.some(line => line === `You fail defending against the ${shot.name}.`)]).toEqual([what, true]);
                expect([blows.length, blows[0] >= 1, blows[0] <= 5]).toEqual([1, true, true]);
                expect([exp('defence'), tokensEarned(q.me())]).toEqual([before.exp, before.tokens]);
                failed.add(shot.name);
            }
            setHitpoints(q.me(), 99);
        }
        unwatch();
        expect([parried.size, failed.size]).toEqual([4, 4]);

        // Off the target it comes down by itself, and the pack is back
        // The target is walled in but for the south: round to a tile the camera looks at
        await player.clickTile(ROUND_IT.x, ROUND_IT.y);
        await q.until(() => at()[1] !== TARGET.y, 6);
        expect([q.me().isItemEquipped(gameId(SHIELD)), q.held(SHIELD)]).toEqual([false, 1]);
        await player.openTab(3);
    }, 900_000);

    it('gives whoever dies on the target with the shield up their pack and their logout button back', async () => {
        const tabs = async (): Promise<number[]> => (await player.look(0)).interfaces.tabs;
        const filled = (all: number[]): number => all.filter(widget => widget > 0).length;
        await q.goTo(BESIDE_IT);
        const before = await tabs();
        // Three dearer things are kept, and the shield is not
        q.give({ [SHIELD]: 1, 'rs:rune_scimitar': 3 });
        await nextShot();
        await q.goTo(TARGET);
        await q.clicksItem(SHIELD, 'Wield');
        await q.until(() => q.me().isItemEquipped(gameId(SHIELD)), 4);
        await time.advance(1);
        expect(filled(await tabs())).toBeLessThan(filled(before));
        dealDamage(q.me(), { damage: 99 });
        await q.until(() => q.me().position.level === 0, 12);
        await time.advance(2);
        expect([q.me().isItemEquipped(gameId(SHIELD)), q.held(SHIELD), q.held('rs:rune_scimitar')]).toEqual([false, 0, 3]);
        expect(await tabs()).toEqual(before);
        await player.openTab(3);
    }, 300_000);

    it("has a poster of the catapult's shots on the wall", async () => {
        await q.goTo({ x: 2840, y: 3541, level: 1 });
        await q.clicks(15657, { x: 2838, y: 3541 }, 'View');
        await q.until(() => q.me().interfaceState.widgetOpen('screen', DEFENCE_POSTER_WINDOW), 10);
        expect(q.me().interfaceState.widgetOpen('screen', DEFENCE_POSTER_WINDOW)).toBe(true);
    }, 120_000);

    it('has either shot thrown in each of the three ways, for Strength experience, tokens and energy', async () => {
        for (const [pile, at, lane, more] of [
            [15664, { x: 2861, y: 3554 }, LANE, 3],
            [15665, { x: 2861, y: 3548 }, { ...LANE, y: 3547 }, 1],
        ] as const) {
            for (const [style, adds, movement, leavesAfter] of [
                ['Standing throw', 30, 4181, 4],
                ['Step and throw', 20, 4182, 1],
                ['Spin and throw', 10, 4183, 4],
            ] as const) {
                let thrown = false;
                for (let attempt = 0; attempt < 25 && !thrown; attempt++) {
                    await q.goTo(lane);
                    q.me().setRunEnergy(FULL_RUN_ENERGY);
                    const before = { exp: exp('strength'), tokens: tokensEarned(q.me()) };
                    await q.clicks(pile, at, 'Throw');
                    await picks(style);
                    const { observations } = await time.advance(14);
                    thrown = tokensEarned(q.me()) > before.tokens;
                    if (thrown) {
                        const begins = observations.find(({ type, id }) => type === 'self.animation' && id === movement);
                        const shot = observations.find(({ type, gfxId }) => type === 'message.CreateProjectile' && gfxId === 690);
                        expect([style, Number(shot?.tick) - Number(begins?.tick)]).toEqual([style, leavesAfter]);
                        const worth = 99 + 100 + adds - (pile === 15664 ? 18 : 22);
                        const yards =
                            1 + [58, 71, 84, 97, 110, 124, 137, 150, 163, 176, 190, 203, 216].filter(from => worth >= from).length;
                        expect(tokensEarned(q.me()) - before.tokens).toBe(yards + more);
                        expect(exp('strength') - before.exp).toBeCloseTo(worth * 0.7, 1);
                        expect(await box()).toContain(`Well done. You threw the shot ${yards} yards!`);
                    }
                    // Its cost, less what comes back meanwhile
                    expect(q.me().runEnergy).toBeLessThan(FULL_RUN_ENERGY - 1_500);
                    q.me().interfaceState.closeAllSlots();
                }
                expect([pile, style, thrown]).toEqual([pile, style, true]);
            }
        }
    }, 900_000);

    it('has no shot thrown with something in hand or out of breath, and dust only for a thrower', async () => {
        await q.goTo(LANE);
        q.me().equipment.set(3, { itemId: gameId('rs:rune_scimitar'), amount: 1 });
        await q.clicks(15664, { x: 2861, y: 3554 }, 'Throw');
        await time.advance(3);
        expect(await box()).toContain('To throw the shot you need your hands free!');
        bare();
        q.me().interfaceState.closeAllSlots();
        q.me().setRunEnergy(500);
        await q.clicks(15664, { x: 2861, y: 3554 }, 'Throw');
        await time.advance(3);
        expect(await box()).toContain("You're too exhausted to throw the shot at this time. Take a break.");
        q.me().interfaceState.closeAllSlots();

        q.give({ 'rs:ashes': 1, 'rs:pestle_and_mortar': 1 });
        await q.clicksItem('rs:pestle_and_mortar', 'Use');
        await player.click(`item:${q.me().inventory.findIndex(gameId('rs:ashes'))}`);
        await time.advance(3);
        expect([q.held('rs:ashes'), q.held('rs:ground_ashes')]).toEqual([0, 1]);
        await q.clicksItem('rs:ground_ashes', 'Dust-hands');
        expect(await q.told(2)).toContain('You dust your hands with the finely ground ash.');
        expect(q.held('rs:ground_ashes')).toBe(0);
        await q.goTo(STORE_ROOM);
        q.give({ 'rs:ground_ashes': 1 });
        await q.clicksItem('rs:ground_ashes', 'Dust-hands');
        expect(await q.told(2)).toContain('You may only dust your hands while in the shotput throwing areas.');
    }, 300_000);

    it('has up to five kegs balanced, each hidden where it stood, two tokens each for Jimmy to write in, until they fall', async () => {
        await q.goTo(STORE_ROOM);
        const before = { tokens: kegTokens(q.me()), left: hitpointsOf(q.me()) };
        // The dice are with them for as long as they pick up
        const dice = jest.spyOn(rng, 'random').mockReturnValue(0);
        for (const [i, [id, varbit, place]] of KEGS.entries()) {
            // Rested for each: a tired one is turned away
            q.me().setRunEnergy(FULL_RUN_ENERGY);
            await q.clicks(id, place, 'Pick-up');
            const seen = await q.until(() => kegsOf(q.me()) === i + 1, 20);
            if (kegsOf(q.me()) !== i + 1) {
                throw new Error(`Keg ${i + 1} is not up: ${lines(seen).join(' | ')}`);
            }
            expect(getVarbitMorphIndex(varbit, q.me().metadata.configs)).toBe(1);
        }
        expect(kegTokens(q.me()) - before.tokens).toBe(10);
        expect(q.me().isItemEquipped(gameId('rs:five_barrels'))).toBe(true);

        // Nothing is put on or taken off meanwhile
        q.give({ 'rs:iron_med_helm': 1 });
        await q.clicksItem('rs:iron_med_helm', 'Wear');
        expect(await q.told(3)).toContain("You're too busy balancing barrels to do that!");

        dice.mockRestore();
        q.me().setRunEnergy(1_000);
        const seen = await q.until(() => kegsOf(q.me()) === 0, 40);
        // They come down between two ticks, and it is told in the next
        seen.push(...(await time.advance(1)).observations);
        expect(lines(seen)).toContain('Some of the barrels hit you on their way to the floor.');
        await time.advance(1);
        const hurt = before.left - hitpointsOf(q.me());
        expect([hurt >= 1 && hurt <= 4, q.me().getEquippedItem('head')]).toEqual([true, null]);
        expect(KEGS.map(([, varbit]) => getVarbitMorphIndex(varbit, q.me().metadata.configs))).toEqual([0, 0, 0, 0, 0]);
    }, 600_000);

    it('has no helm put on while a keg is lifted: the hands are full', async () => {
        const HELM = 'rs:iron_med_helm';
        await q.goTo(STORE_ROOM);
        if (q.held(HELM) === 0) {
            q.give({ [HELM]: 1 });
        }
        q.me().setRunEnergy(FULL_RUN_ENERGY);
        const picks = jest.spyOn(q.me(), 'sendMessage');
        const lifts = () => picks.mock.calls.some(([line]) => String(line).startsWith('You pick up the keg'));
        await player.openTab(3);
        const helm = `item:${q.me().inventory.findIndex(gameId(HELM))}`;
        await q.clicks(KEGS[0][0], KEGS[0][2], 'Pick-up');
        await q.until(lifts, 20);
        expect([lifts(), kegsOf(q.me())]).toEqual([true, 0]);
        // At once: the keg is on their head two ticks later, and till then a script holds what they carry
        await player.click(helm, 'Wear');
        await time.advance(5);
        expect([kegsOf(q.me()), q.me().isItemEquipped(gameId(HELM)), q.held(HELM) > 0]).toEqual([1, false, true]);
        expect(getVarbitMorphIndex(KEGS[0][1], q.me().metadata.configs)).not.toBe(0);
        picks.mockRestore();
        await q.goTo({ x: 2858, y: 3548, level: 1 });
        expect([kegsOf(q.me()), q.held(HELM) > 0]).toEqual([0, true]);
    }, 180_000);

    it('takes the kegs off whoever leaves the room', async () => {
        await q.goTo(STORE_ROOM);
        await q.clicks(KEGS[0][0], KEGS[0][2], 'Pick-up');
        await q.until(() => kegsOf(q.me()) === 1, 20);
        expect(kegsOf(q.me())).toBe(1);
        await q.goTo({ x: 2858, y: 3548, level: 1 });
        expect([kegsOf(q.me()), q.me().getEquippedItem('head')]).toEqual([0, null]);
    }, 180_000);
});
