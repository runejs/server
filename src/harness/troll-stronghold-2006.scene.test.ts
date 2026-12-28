import { findNpc } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { canStandAt } from '@engine/world/map/standing';
import { Position } from '@engine/world/position';
import { combatStateOf, hitpointsOf, isDying, maxHitpointsOf, setHitpoints, underAttackBy } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { turnOn } from '@plugins/combat/core/turn-on';
import { activatePrayer, deactivateAllPrayers, prayerByKey } from '@plugins/combat/prayer/prayers';
import { Stage } from '@plugins/quests/troll-stronghold/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { onFoot } from './util/on-foot';
import { questAt } from './util/quest-at';

/**
 * The trolls' mountain and their stronghold against the list of what must be so there in 2006 (research/SHOULD-BE-SO-2006.md, section 7),
 * by its rows. Rows 1 to 3, 5, 11, 14 and 16 to 18 are the quest's, whose scene is troll-stronghold-quest.scene.test.ts.
 * Rows 6 and 7 are Dad, the champion (world/trollheim/dad.plugin.ts).
 */
type Tile = [x: number, y: number, level: number];
const STURDY = 99;
const FLIES_BACK = 1157;

describe('the trolls, as they were in 2006', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let chat: Conversation;
    let foot: ReturnType<typeof onFoot>;
    const said: string[] = [];

    const self = () => scene.world.findPlayer(scene.username)!;
    const goTo = async ([x, y, level]: Tile) => {
        self().teleport(new Position(x, y, level));
        self().skills.setLevel('hitpoints', STURDY);
        await time.advance(3);
        said.length = 0;
    };
    const npcOf = (key: string): Npc => scene.world.npcList.find((npc): npc is Npc => npc?.key === key && npc.exists)!;
    /** Who is seen from where the player stands, by name, each with the combat level the client has for them. */
    const inSight = async (radius: number) =>
        (await player.look(radius)).entities
            .filter(({ type }) => type === 'npc')
            .map(({ name, index }) => ({ name, level: findNpc(scene.world.npcList[index!]!.key).combatLevel }));
    /** What the player loses, tick by tick; they are made whole after each. */
    const losses = async (ticks: number): Promise<number[]> => {
        const lost: number[] = [];
        for (let tick = 0; tick < ticks; tick++) {
            self().skills.setLevel('hitpoints', STURDY);
            await time.advance(1);
            lost.push(STURDY - self().skills.getLevel('hitpoints'));
        }
        return lost;
    };
    const pray = (key: string) => {
        self().skills.setLevel('prayer', 99);
        expect(activatePrayer(self(), prayerByKey(key)!)).toBe(true);
    };
    /** Back in Lumbridge until nobody counts the player as in a fight. */
    const getAway = async () => {
        deactivateAllPrayers(self());
        await goTo([3222, 3218, 0]);
        await time.advance(20);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1125, leaveOutNpcSpawns: [] });
        scene.placePlayer({
            at: { x: 2904, y: 3620 },
            skills: { attack: 99, strength: 1, hitpoints: 99, defence: 1, prayer: 99, ranged: 99, magic: 99, agility: 15 },
            settings: { autoRetaliateEnabled: false },
        });
        ({ player, time } = await scene.begin());
        const { advance } = time;
        time.advance = async ticks => {
            const passed = await advance.call(time, ticks);
            for (const { type, message } of passed.observations) {
                if (type === 'message.ReceiveChatboxMessage') {
                    said.push(String(message));
                }
            }
            return passed;
        };
        chat = new Conversation(player, time);
        foot = onFoot(scene, player, time);
        questAt(self(), 'rs:troll_stronghold', Stage.started);
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    describe('6: Dad', () => {
        const dad = () => npcOf('rs:dad');
        /** On the tile west of his middle. */
        const beside = async () => {
            const { x, y, level } = dad().position;
            await goTo([x - 1, y + 1, level]);
        };
        const click = (option: string) => player.click(`npc:${dad().worldIndex}`, option);
        const goOn = async () => {
            await time.advance(1);
            await chat.click('Click here to continue');
        };

        it('is of level 101, and speaks to who comes', async () => {
            await beside();
            expect((await inSight(10)).find(({ name }) => name === 'Dad')?.level).toBe(101);
            await click('Talk-to');
            await chat.until('What tiny human do in troll arena?');
            await goOn();
            await chat.until('Why are you called Dad?');
            await time.advance(1);
            await chat.click('Eek! No thanks.');
            await chat.until('Eek! No thanks.');
            await goOn();
            await chat.until('Coward. Dad wait for braver fighter.');
            await goOn();
            await time.advance(10);
            expect(combatStateOf(dad()).target).not.toBe(self());
        });

        it('is challenged by talking, may then be attacked, and sends his challenger flying', async () => {
            await beside();
            await click('Talk-to');
            await chat.until('What tiny human do in troll arena?');
            await goOn();
            await chat.until('I accept your challenge!');
            await time.advance(1);
            await chat.click('I accept your challenge!');
            await goOn();
            await chat.until('Tiny human brave. Dad squish!');
            await goOn();
            await time.advance(1);
            expect(combatStateOf(dad()).target).toBe(self());
            // A click made while his trunk has the player in the air is lost, so they click again; one made on their feet is not
            const lost: string[] = [];
            for (let clicks = 0; clicks < 10 && combatStateOf(self()).target !== dad(); clicks++) {
                self().skills.setLevel('hitpoints', STURDY);
                const inTheAir = self().delayManager.isDelayed();
                await click('Attack');
                await time.advance(2);
                if (combatStateOf(self()).target !== dad()) {
                    lost.push(inTheAir || self().delayManager.isDelayed() ? 'in the air' : `on their feet, told ${said.join(' | ')}`);
                }
            }
            expect(lost.filter(why => why !== 'in the air')).toEqual([]);
            expect(combatStateOf(self()).target).toBe(dad());
            let struck = false;
            for (let tick = 0; tick < 20 && !struck; tick++) {
                self().skills.setLevel('hitpoints', STURDY);
                await time.advance(1);
                struck = underAttackBy(dad()).includes(self());
            }
            expect(struck).toBe(true);
            const flights: number[] = [];
            const trace: string[] = [];
            const moves = jest.spyOn(self(), 'playAnimation');
            for (let tick = 0; tick < 300 && flights.length < 3; tick++) {
                self().skills.setLevel('hitpoints', STURDY);
                const before = self().position.copy();
                await time.advance(1);
                const flew = moves.mock.calls.some(
                    ([what]) => typeof what === 'object' && what !== null && 'id' in what && what.id === FLIES_BACK,
                );
                moves.mockClear();
                const [me, he] = [self(), dad()];
                trace.push(
                    [
                        `${tick}: ${me.position.x},${me.position.y}${flew ? ' flies' : ''}${isDying(me) ? ' dying' : ''} ${me.skills.getLevel('hitpoints')}`,
                        `him ${he.position.x},${he.position.y} ${hitpointsOf(he)}${combatStateOf(he).target === me ? '' : ' at peace'}`,
                        `on me ${underAttackBy(me).map(other => (other as Npc).key)}`,
                    ].join(', '),
                );
                expect([me.position.x, me.position.y, canStandAt(activeWorld.globalInstance, me.position)]).toEqual([
                    me.position.x,
                    me.position.y,
                    true,
                ]);
                if (flew && !self().position.equals(before)) {
                    const middle = [dad().position.x + 1, dad().position.y + 1];
                    flights.push(Math.max(Math.abs(self().position.x - middle[0]), Math.abs(self().position.y - middle[1])));
                    // Back to the middle, or he would have them against the rock before long, where nobody flies
                    self().teleport(new Position(2911, 3612, 0));
                }
            }
            moves.mockRestore();
            const [last] = trace
                .map((line, i) => [line, i] as const)
                .filter(([line]) => line.includes('at peace'))
                .map(([, i]) => i);
            expect({ flights, whenHeStopped: last === undefined ? [] : trace.slice(Math.max(0, last - 6), last + 3) }).toEqual({
                flights: [7, 7, 7],
                whenHeStopped: [],
            });
        });

        it('is whole again once his challenger has left the arena', async () => {
            setHitpoints(dad(), 50);
            await goTo([2894, 3619, 0]);
            await time.advance(3);
            expect(hitpointsOf(dad())).toBe(maxHitpointsOf(dad()));
            expect(combatStateOf(dad()).target ?? null).toBeNull();
        });

        it('gives up where he stands before he is dead, and is not fought again', async () => {
            await beside();
            // His challenge has been taken up already: he says no more about it
            await click('Attack');
            await time.advance(3);
            expect(combatStateOf(dad()).target).toBe(self());
            setHitpoints(dad(), 19);
            dealDamage(dad(), { source: self(), damage: 5 });
            await chat.until('Stop! You win. Not hurt Dad.');
            expect(isDying(dad())).toBe(false);
            const stood = dad().position.copy();
            expect(hitpointsOf(dad())).toBe(maxHitpointsOf(dad()));
            await goOn();
            await chat.until("I'm not done yet! Prepare to die!");
            await time.advance(10);
            expect(dad().position.equals(stood)).toBe(true);
            await chat.click("I'll be going now.");
            await goOn();
            expect(Math.max(...(await losses(20)))).toBe(0);
            await beside();
            await click('Attack');
            await time.advance(3);
            expect(said).toContain("You don't need to fight him again.");
        });

        it('7: leaves the other gate to whoever beat him', async () => {
            await goTo([2917, 3628, 0]);
            await foot.use(3786, [2917, 3629], 'Open');
            expect(foot.where()[1]).toBe(3629);
        });
    });

    it('4: rocks fly at who walks below the thrower trolls, and Protect from Missiles stops them', async () => {
        await getAway();
        const thrower = npcOf('rs:thrower_troll:1102');
        const { x, y, level } = thrower.position;
        const below = [6, 5, 4].map(down => new Position(x, y - down, level)).find(tile => canStandAt(activeWorld.globalInstance, tile))!;
        await goTo([below.x, below.y, below.level]);
        const unguarded = await losses(60);
        expect(Math.max(...unguarded)).toBeGreaterThan(0);
        pray('protect_from_missiles');
        await losses(4);
        expect(Math.max(...(await losses(60)))).toBe(0);
    });

    it('8: has mountain trolls of level 69 and 71 behind its door', async () => {
        await getAway();
        const levels = new Set<number>();
        for (const at of [
            [2837, 10090, 2],
            [2836, 10082, 2],
        ] as Tile[]) {
            await goTo(at);
            for (const { name, level } of await inSight(12)) {
                if (name === 'Mountain Troll') {
                    levels.add(level!);
                }
            }
        }
        expect([...levels].sort()).toEqual([69, 71]);
    });

    it('9 and 10: has a general of level 113 west of the door, who hits over 35 but for Protect from Melee', async () => {
        await getAway();
        const general = npcOf('rs:troll_general');
        expect(general.position.level).toBe(2);
        expect(general.position.x).toBeLessThan(2837);
        const { x, y, level } = general.position;
        // Alone with him: the others would do half the hitting
        const others = scene.world.npcList.filter(
            npc => npc?.exists && npc !== general && npc.position.level === 2 && npc.key.includes('troll'),
        );
        others.forEach(npc => scene.world.deregisterNpc(npc!));
        await goTo([x, y, level]);
        expect((await inSight(10)).find(({ name }) => name === 'Troll General')?.level).toBe(113);
        turnOn(general, self());
        expect(Math.max(...(await losses(400)))).toBeGreaterThan(35);
        pray('protect_from_melee');
        await losses(4);
        const guarded: number[] = [];
        for (let round = 0; round < 6; round++) {
            self().skills.setLevel('prayer', 99);
            guarded.push(...(await losses(10)));
        }
        expect(Math.max(...guarded)).toBe(0);
    }, 240_000);

    it('12 and 13: has a prison two stairs down in the north-east, where two guards sleep', async () => {
        await getAway();
        await goTo([2845, 10108, 2]);
        await foot.use(3789, [2843, 10108], 'Climb-down');
        expect(foot.where()[2]).toBe(1);
        // The prison's door between the two stairs wants its key, which is the quest's
        await goTo([2852, 10109, 1]);
        await foot.use(3789, [2852, 10107], 'Climb-down');
        expect(foot.where()[2]).toBe(0);
        await goTo([2834, 10080, 0]);
        const guards = (await inSight(12)).filter(({ name }) => name === 'Twig' || name === 'Berry');
        expect(guards.map(({ name }) => name).sort()).toEqual(['Berry', 'Twig']);
    });

    it('15: leaves the key to a cell when Twig is killed', async () => {
        await getAway();
        const twig = npcOf('rs:twig:1128');
        await goTo([twig.position.x + 2, twig.position.y, 0]);
        const drops = jest.spyOn(twig.instance, 'spawnWorldItem');
        dealDamage(twig, { source: self(), damage: 200 });
        await time.advance(10);
        const left = drops.mock.calls.map(([item]) => (typeof item === 'number' ? item : item.itemId));
        drops.mockRestore();
        expect(left).toContain(gameId('rs:cell_key_1'));
    });

    it('19: stands up to arrows, and is weak against blows', async () => {
        const troll = npcOf('rs:mountain_troll:1138');
        // Alone with it: another that strikes first would keep the player from it
        scene.world.npcList
            .filter(npc => npc?.exists && npc !== troll && npc.position.level === troll.position.level && npc.key.includes('troll'))
            .forEach(npc => scene.world.deregisterNpc(npc!));
        /** Of a hundred attacks with what is worn, how many hurt it: by the attack, for a bow is quicker than a sword. */
        const landed = async (hold: () => Promise<void>, ticks: number): Promise<number> => {
            await getAway();
            await hold();
            const { x, y, level } = troll.position;
            await goTo([x + 2, y, level]);
            await player.click(`npc:${troll.worldIndex}`, 'Attack');
            let [attacks, hits] = [0, 0];
            for (let tick = 0, due = combatStateOf(self()).nextAttackTick; tick < ticks; tick++) {
                self().skills.setLevel('hitpoints', STURDY);
                setHitpoints(troll, 90);
                await time.advance(1);
                hits += hitpointsOf(troll) < 90 ? 1 : 0;
                attacks += combatStateOf(self()).nextAttackTick === due ? 0 : 1;
                due = combatStateOf(self()).nextAttackTick;
            }
            expect(attacks).toBeGreaterThan(ticks / 5);
            return (hits / attacks) * 100;
        };
        const wear =
            (...items: [string, number][]) =>
            async () => {
                self().equipment.clear();
                self().skills.setLevel('strength', 99);
                for (const [key, amount] of items) {
                    self().inventory.clear();
                    self().giveItem({ itemId: gameId(key), amount });
                    await player.openTab(3);
                    await time.advance(1);
                    await player.click('item:0', 'Wield');
                    await time.advance(2);
                }
            };
        const blows = await landed(wear(['rs:rune_scimitar', 1]), 300);
        const arrows = await landed(wear(['rs:shortbow', 1], ['rs:iron_arrow', 500]), 1200);
        // By the formulas some 86 and 40 of a hundred hurt it (40.3 of 20,000 shots); of 75 shots 56 in a hundred did once, so it is 300
        expect(blows).toBeGreaterThan(65);
        expect(arrows).toBeLessThan((blows * 2) / 3);
    }, 400_000);

    it.each([
        ['Burntmeat in the kitchen, where the drawers are', [2846, 10054, 1], ['Burntmeat'], 3816],
        ['Ug in the room west of the entrance', [2829, 10066, 1], ['Ug'], undefined],
        ['Aga and Arrg in the quarters', [2830, 10100, 1], ['Aga', 'Arrg'], undefined],
    ] as [string, Tile, string[], number | undefined][])('20: has %s', async (_where, at, names, thing) => {
        await goTo(at);
        const { entities } = await player.look(12);
        expect(entities.filter(({ type }) => type === 'npc').map(({ name }) => name)).toEqual(expect.arrayContaining(names));
        if (thing) {
            expect(entities.some(({ type, id }) => type === 'object' && id === thing)).toBe(true);
        }
    });
});
