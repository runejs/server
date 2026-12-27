import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import type { SkillName } from '@engine/world/actor/skills';
import { Position } from '@engine/world/position';
import { attackStyleTables, selectStyle, weaponStyleOf } from '@plugins/combat/core/attack-styles';
import { combatStateOf, hitpointsOf, isDying, setHitpoints } from '@plugins/combat/core/combat-state';
import { ANIMATED, type Metal, suitOf, suitsKept } from '@plugins/minigames/warriors-guild/animator';
import { KINDS, POSTER_WINDOW, isRightFor } from '@plugins/minigames/warriors-guild/dummies';
import { tokensEarned } from '@plugins/minigames/warriors-guild/tokens';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { quester } from './util/quester';

/**
 * The games of the Warriors' Guild's ground floor (Jagex's manual, article 2626): the dummies on their recorded clock (OSRS 1685, 1688,
 * 3144 and others), and armour brought to life, tick for tick as recorded (OSRS 3276, 3138).
 */
describe("the Warriors' Guild's ground floor", () => {
    const TOKEN = 'rs:warrior_guild_token';
    const ANIMATOR = 'object:15621@2851,3536';
    const BEFORE_IT = { x: 2851, y: 3538 };
    const AMONG_DUMMIES = { x: 2857, y: 3551 };
    /** Each kind, its object, and where it stands: the first is the one to click. */
    const HOLES: Record<string, { id: number; at: [number, number][] }> = {
        accurate: { id: 15624, at: [[2856, 3554]] },
        slash: { id: 15625, at: [[2858, 3554]] },
        aggressive: { id: 15626, at: [[2860, 3553]] },
        controlled: {
            id: 15627,
            at: [
                [2855, 3552],
                [2860, 3551],
            ],
        },
        crush: { id: 15628, at: [[2859, 3549]] },
        stab: { id: 15629, at: [[2857, 3549]] },
        defensive: { id: 15630, at: [[2855, 3550]] },
    };
    const TOKENS: [Metal, number][] = [
        ['bronze', 5],
        ['iron', 10],
        ['steel', 15],
        ['black', 20],
        ['mithril', 25],
        ['adamant', 30],
        ['rune', 40],
    ];
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let q: ReturnType<typeof quester>;

    const spawnedOn = ([x, y]: [number, number]): number[] =>
        q
            .me()
            .instance.getTileModifications(new Position(x, y, 0))
            .mods.spawnedObjects.map(({ objectId }) => objectId);
    const isUp = (kind: string): boolean[] => HOLES[kind].at.map(place => spawnedOn(place).includes(HOLES[kind].id));
    const kindUp = (): string | undefined => KINDS.find(kind => isUp(kind).some(Boolean));
    /** Waits for the next dummy to come up. */
    const nextUp = async (): Promise<string> => {
        const before = kindUp();
        await q.until(() => kindUp() !== undefined && kindUp() !== before, 60);
        return kindUp()!;
    };
    const wields = (key: string | null): void => {
        const { equipment } = q.me();
        equipment.set(3, key ? { itemId: gameId(key), amount: 1 } : null);
    };
    /** Takes up a weapon and the style on its tab that is right for the dummy, or wrong. */
    const readyFor = (kind: string, right = true): void => {
        wields(kind === 'crush' && right ? null : 'rs:rune_scimitar');
        const style = weaponStyleOf(q.me());
        const index = attackStyleTables[style].styles.findIndex(each => isRightFor(kind as (typeof KINDS)[number], each) === right);
        selectStyle(q.me(), style, index);
    };
    const whack = (kind: string): Promise<void> => {
        const [x, y] = HOLES[kind].at[0];
        return q.clicks(HOLES[kind].id, { x, y }, 'Hit');
    };
    const armour = (): Npc | undefined =>
        scene.world.npcList.find((npc): npc is Npc => !!npc?.exists && ANIMATED.includes(npc.key) && !isDying(npc));
    /** What lies in the room of the animators, down to the corner a suit may run to. */
    const itemsLying = () =>
        [3533, 3541].flatMap(y =>
            [...scene.world.globalInstance.getInstancedChunk(new Position(2851, y, 0)).mods.values()].flatMap(
                ({ worldItems }) => worldItems,
            ),
        );
    const lying = (): Record<number, number> => Object.fromEntries(itemsLying().map(({ itemId, amount }) => [itemId, amount]));
    const box = async (): Promise<string> => {
        const { widgets } = await player.interfaces();
        return [...(widgets.dialogue ?? []), ...(widgets.chatbox ?? [])]
            .map(({ text }) => text ?? '')
            .join(' ')
            .replace(/<br>|\s+/g, ' ');
    };
    /** One that ran for the corner may come back to the other side of the animator, and stand there: then it is gone after. */
    const untilBeaten = async (suit: Npc, ticks: number): Promise<void> => {
        await q.until(() => !armour(), ticks);
        for (let blow = 0; blow < 10 && armour(); blow++) {
            await clickInView(player, time, `npc:${suit.worldIndex}`, 'Attack');
            await q.until(() => !armour(), 25);
        }
    };
    const layDown = async (metal: Metal): Promise<void> => {
        await q.goTo(BEFORE_IT);
        q.me().inventory.clear();
        q.give(Object.fromEntries(suitOf(metal).map(piece => [piece, 1])));
        await q.uses(suitOf(metal)[1], ANIMATOR);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 4161, leaveOutNpcSpawns: [] });
        const skills: Partial<Record<SkillName, number>> = { attack: 99, strength: 99, defence: 99, hitpoints: 99 };
        scene.placePlayer({ at: AMONG_DUMMIES, skills });
        ({ player, time } = await scene.begin());
        q = quester(scene, player, time);
        await time.advance(3);
    }, 300_000);

    beforeEach(() => {
        q.me().interfaceState.closeAllSlots();
        setHitpoints(q.me(), 99);
        // One left over from a test that failed is not the next one's
        armour()?.despawn();
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('has one kind of dummy up at a time, eight ticks a turn, and and a kind that is drawn again stays up', async () => {
        await q.goTo(AMONG_DUMMIES);
        await nextUp();
        const turns: { kind: string; ticks: number }[] = [];
        const sounds: Observation[] = [];
        for (let tick = 0; tick < 90; tick++) {
            const kind = kindUp()!;
            expect(KINDS.filter(each => isUp(each).some(Boolean))).toEqual([kind]);
            const last = turns.at(-1);
            if (last?.kind === kind) {
                last.ticks++;
            } else {
                turns.push({ kind, ticks: 1 });
            }
            sounds.push(...(await time.advance(1)).observations.filter(({ type }) => type === 'message.PlaySoundAtPosition'));
        }
        const whole = turns.slice(1, -1);
        expect(whole.length).toBeGreaterThanOrEqual(5);
        // The second of the controlled pair goes a tick after the first
        expect(whole.filter(({ kind, ticks }) => (ticks - (kind === 'controlled' ? 1 : 0)) % 8 !== 0)).toEqual([]);
        expect(sounds.length).toBeGreaterThanOrEqual(whole.length * 2);
    }, 240_000);

    it('gives 15 Attack experience and 2 tokens in the book for each of the seven, struck in its own way', async () => {
        const struck = new Set<string>();
        for (let turn = 0; turn < 70 && struck.size < KINDS.length; turn++) {
            const kind = await nextUp();
            if (struck.has(kind)) {
                continue;
            }
            readyFor(kind);
            const before = [q.me().skills.attack.exp, tokensEarned(q.me())];
            await whack(kind);
            const said = await q.told(4);
            if (!said.includes('You whack the dummy successfully!')) {
                // It sank before the player got to it, but it never was the wrong style
                expect(said).not.toContain('You whack the dummy with the wrong attack style.');
                continue;
            }
            expect([q.me().skills.attack.exp - before[0], tokensEarned(q.me()) - before[1]]).toEqual([15, 2]);
            struck.add(kind);
        }
        expect([...struck].sort()).toEqual([...KINDS].sort());
    }, 600_000);

    it('stuns whoever strikes one in the wrong way, and gives them nothing', async () => {
        for (let turn = 0; turn < 10; turn++) {
            const kind = await nextUp();
            readyFor(kind, false);
            const before = [q.me().skills.attack.exp, tokensEarned(q.me())];
            await whack(kind);
            const seen = await q.until(() => q.me().delayManager.holdsFeet(), 6);
            if (q.me().delayManager.holdsFeet()) {
                expect(seen.some(({ message }) => String(message).includes('wrong attack style'))).toBe(true);
                // Heard with its stars: Jagex's "stunned"
                expect(seen.some(({ type, soundId }) => type.startsWith('message.PlaySound') && Number(soundId) === 2727)).toBe(true);
                expect([q.me().skills.attack.exp, tokensEarned(q.me())]).toEqual(before);
                return;
            }
        }
        throw new Error('No dummy was struck in ten turns.');
    }, 240_000);

    it('has a poster of the dummies on the wall', async () => {
        await time.advance(4);
        await q.clicks(15656, { x: 2854, y: 3552 }, 'View');
        await q.until(() => q.me().interfaceState.widgetOpen('screen', POSTER_WINDOW), 10);
        expect(q.me().interfaceState.widgetOpen('screen', POSTER_WINDOW)).toBe(true);
    }, 120_000);

    it('brings a suit of iron to life on the recorded ticks, and gives back what is left of it when beaten', async () => {
        wields('rs:rune_scimitar');
        const arrow = jest.spyOn(q.me().outgoingPackets, 'showNpcHintIcon');
        const arrowGone = jest.spyOn(q.me().outgoingPackets, 'hideHintIcon');
        await layDown('iron');
        const seen: Observation[] = [];
        for (let tick = 0; tick < 18; tick++) {
            seen.push(...(await time.advance(1)).observations);
        }
        const tickOf = (what: (seen: Observation) => boolean): number => seen.find(what)?.tick ?? Number.NaN;
        const mine = (id: number) => tickOf(({ type, id: animation }) => type === 'self.animation' && animation === id);
        const its = (id: number) => tickOf(({ type, animation }) => type === 'npc.animation' && animation === id);
        const start = mine(827);
        expect([mine(820), its(4166), tickOf(({ text }) => text === "I'm ALIVE!")].map(tick => tick - start)).toEqual([1, 3, 4]);
        expect([5, 7]).toContain(its(386) - start);
        expect(arrow).toHaveBeenCalledTimes(1);
        expect(suitOf('iron').map(q.held)).toEqual([0, 0, 0]);

        // It is fought by whoever it sets upon, who strikes back
        await untilBeaten(armour()!, 100);
        seen.push(...(await time.advance(4)).observations);
        expect(arrowGone).toHaveBeenCalled();
        const left = lying();
        expect(left[gameId(TOKEN)]).toBe(10);
        expect([left[gameId('rs:iron_full_helm')], left[gameId('rs:iron_platebody')]]).toEqual([1, 1]);
        const pile = (await player.look(6)).groundItems.find(({ id }) => id === gameId(TOKEN));
        await player.click(pile!.ref, 'Take');
        await q.until(() => q.held(TOKEN) > 0, 8);
        expect(q.held(TOKEN)).toBe(10);
        arrow.mockRestore();
        arrowGone.mockRestore();
    }, 300_000);

    it.each(TOKENS)(
        'a suit of %s is worth %d tokens',
        async (metal, tokens) => {
            wields('rs:rune_scimitar');
            itemsLying().forEach(item => scene.world.globalInstance.despawnWorldItem(item));
            await layDown(metal);
            await q.until(() => armour() !== undefined, 12);
            expect(armour()?.key).toBe(`rs:animated_${metal}_armour`);
            const suit = armour()!;
            setHitpoints(suit, 1);
            await untilBeaten(suit, 60);
            const { target, laidLow } = combatStateOf(suit);
            const how = `it is at ${suit.position.key}, after the player: ${target === q.me()}, running: ${laidLow}`;
            expect(armour() && how).toBeUndefined();
            await time.advance(4);
            expect(lying()[gameId(TOKEN)]).toBe(tokens);
        },
        300_000,
    );

    it('has a nearly beaten suit fight on while its owner stands on its only way out', async () => {
        wields(null);
        q.me().skills.setLevel('strength', 1);
        await layDown('rune');
        await q.until(() => armour() !== undefined, 12);
        const suit = armour()!;
        await time.advance(2);
        q.me().teleport(new Position(2851, 3538, 0));
        suit.teleport(new Position(2851, 3537, 0));
        await time.advance(1);
        await clickInView(player, time, `npc:${suit.worldIndex}`, 'Attack');
        let everRan = false;
        for (let tick = 0; tick < 120; tick++) {
            setHitpoints(suit, 11);
            setHitpoints(q.me(), 99);
            await time.advance(1);
            everRan ||= !!combatStateOf(suit).laidLow;
        }
        expect([everRan, suit.position.x, suit.position.y]).toEqual([false, 2851, 3537]);
        expect(combatStateOf(suit).target).toBe(q.me());
        expect(combatStateOf(q.me()).target).toBe(suit);
        suit.despawn();
        q.me().skills.setLevel('strength', 99);
        await time.advance(1);
    }, 300_000);

    it('has a nearly beaten suit run for the corner, not to be hit on the way, and fight on from there', async () => {
        // A fist too weak to fell it before it runs
        wields(null);
        q.me().skills.setLevel('strength', 1);
        await layDown('rune');
        await q.until(() => armour() !== undefined, 12);
        const suit = armour()!;
        await time.advance(3);
        // Out of its way: from one tile off, where the dice may have them step, they would wall it in
        q.me().teleport(new Position(2851, 3540, 0));
        await q.until(() => suit.position.y > 3537, 10);
        const corner = () => suit.position.x === 2849 && suit.position.y === 3534;
        // Kept near its end until the dice have it run
        for (let tick = 0; tick < 300 && !combatStateOf(suit).laidLow; tick++) {
            setHitpoints(suit, 11);
            setHitpoints(q.me(), 99);
            await time.advance(1);
        }
        expect(combatStateOf(suit).laidLow).toBe(true);
        const left = hitpointsOf(suit);
        await q.until(corner, 20);
        expect([corner(), hitpointsOf(suit)]).toEqual([true, left]);
        await time.advance(2);
        expect(combatStateOf(suit).target).toBe(q.me());
        suit.despawn();
        q.me().skills.setLevel('strength', 99);
        await time.advance(1);
    }, 300_000);

    it('asks for the whole suit, and Shanomi for plain plate', async () => {
        await q.goTo(BEFORE_IT);
        q.me().inventory.clear();
        q.give({ 'rs:steel_platebody': 1, 'rs:black_platebody_t': 1 });
        await q.uses('rs:steel_platebody', ANIMATOR);
        await time.advance(5);
        expect(await box()).toContain('You need a suitable platebody, legs and full helm of the same type');
        q.me().interfaceState.closeAllSlots();
        await q.uses('rs:black_platebody_t', ANIMATOR);
        await time.advance(5);
        expect(await box()).toContain('Plain full plate armour in those machines only you may use');
        expect([q.held('rs:steel_platebody'), q.held('rs:black_platebody_t'), armour()]).toEqual([1, 1, undefined]);
    }, 240_000);

    it('has Shanomi hand back armour that nobody beat in five minutes', async () => {
        await layDown('rune');
        await q.until(() => armour() !== undefined, 12);
        await time.advance(3);
        await q.goTo({ x: 2852, y: 3550, level: 1 });
        await time.advance(500);
        expect([armour(), suitsKept(q.me())]).toEqual([undefined, ['rune']]);
        await q.goTo({ x: 2856, y: 3542 });
        expect(await q.talksTo('rs:shanomi', ['My armour disappeared!'])).toContain('Collected your armour I did.');
        expect([suitOf('rune').map(q.held), suitsKept(q.me())]).toEqual([[1, 1, 1], []]);
    }, 300_000);

    it('loses the armour of a player who logs out', async () => {
        await layDown('rune');
        await q.until(() => armour() !== undefined, 12);
        // Out of the fight, where they may leave
        await time.advance(3);
        await q.goTo({ x: 2852, y: 3550, level: 1 });
        await time.advance(20);
        await scene.relog(time);
        expect([armour(), suitsKept(q.me()), suitOf('rune').map(q.held)]).toEqual([undefined, [], [0, 0, 0]]);
    }, 240_000);
});
