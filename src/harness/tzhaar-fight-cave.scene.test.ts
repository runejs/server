import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { canStandAt } from '@engine/world/map/standing';
import { Position } from '@engine/world/position';
import { hitpointsOf, isDying } from '@plugins/combat/core/combat-state';
import { dealDamage, queueHit } from '@plugins/combat/core/hits';
import { caveRunOf } from '@plugins/minigames/tzhaar/fight-cave.plugin';
import { JAD, LAST_WAVE, SMALL_TZ_KEK, monstersOf, placesOf } from '@plugins/minigames/tzhaar/waves';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The TzHaar Fight Cave (minigames/tzhaar/fight-cave.plugin.ts), gone into by its mouth: one runs in, the waves come as recorded,
 * each in the tick the one before is gone; after TzTok-Jad one stands by TzHaar-Mej-Jal with the cape of fire. The way out and a
 * death pay for how far one came, and cost nothing.
 */
const MOUTH = 9356;
const WAY_OUT = 9357;
const BY_THE_MOUTH = { x: 2438, y: 5168 };
const LOGOUT_TAB = 10;
const LOGOUT = `widget:${(182 << 16) | 6}`;
/** On film: video lsgh7i6-Erw, 13 September 2006. */
const NOT_YET = "You can't logout until 10 seconds after the end of combat.";
const SWORD = gameId('rs:rune_scimitar');

describe('the TzHaar Fight Cave', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const at = () => [self().position.x, self().position.y];
    const tokkul = () => self().inventory.amount(gameId('rs:tokkul'));
    const monsters = (): Npc[] => {
        const { arena } = caveRunOf(self())!;
        return scene.world.npcList.filter(npc => npc?.exists && npc.instance === arena.instance);
    };
    const chatbox = async (): Promise<string> =>
        ((await player.interfaces()).widgets.chatbox ?? [])
            .filter(({ text, visible }) => text && visible)
            .map(({ text }) => text)
            .join(' ');
    const goIn = async (): Promise<number> => {
        const mouth = (await player.look(6)).entities.find(({ type, id }) => type === 'object' && id === MOUTH)!;
        await player.click(mouth.ref, 'Enter');
        for (let tick = 0; tick < 10 && !caveRunOf(self()); tick++) {
            await time.advance(1);
        }
        return scene.world.currentTick;
    };
    /** Strikes down whatever stands, a tick at a time, until the wave comes. */
    const fightTo = async (wave: number): Promise<void> => {
        // A wave is dead in four ticks, with what a Tz-Kek fell into in eight
        for (let tick = 0; caveRunOf(self())!.wave < wave; tick++) {
            if (tick > 20) {
                throw new Error(`wave ${wave} never came: ${monsters().map(npc => `${npc.key} dying ${isDying(npc)}`)}`);
            }
            for (const npc of monsters().filter(npc => !isDying(npc))) {
                dealDamage(npc, { damage: 1000, source: self() });
            }
            self().skills.setLevel('hitpoints', 5000);
            await time.advance(1);
        }
    };
    /** Strikes down all of the wave, with what a Tz-Kek falls into. */
    const clear = async (): Promise<void> => {
        for (let tick = 0; tick < 20 && monsters().length > 0; tick++) {
            for (const npc of monsters().filter(npc => !isDying(npc))) {
                dealDamage(npc, { damage: 1000, source: self() });
            }
            await time.advance(1);
        }
        expect(monsters()).toEqual([]);
    };
    const said = async (): Promise<string[]> => (await player.look(1)).chat.map(({ text }) => text);
    const outside = () => {
        const [x, y] = at();
        return Math.max(Math.abs(x - 2438), Math.abs(y - 5170)) <= 2 && self().instance === scene.world.globalInstance;
    };

    beforeEach(async () => {
        scene = await Scene.create({ seed: 951 });
        const all = { attack: 99, strength: 99, defence: 99, ranged: 99, magic: 99, prayer: 99, hitpoints: 99 };
        scene.placePlayer({ at: BY_THE_MOUTH, skills: all, inventory: [SWORD], settings: { autoRetaliateEnabled: false } });
        ({ player, time } = await scene.begin());
    }, 180_000);

    afterEach(async () => {
        await scene.destroy();
    });

    it('is run into, and its first wave comes six ticks after', async () => {
        const entered = await goIn();
        expect(self().instance).toBe(caveRunOf(self())!.arena.instance);
        await time.advance(1);
        expect(await chatbox()).toContain("You're on your own now JalYt");
        await time.advance(2);
        // On the way in from (2413,5116) without another click
        expect(at()[1]).toBeLessThan(5114);
        expect([caveRunOf(self())!.wave, monsters()]).toEqual([0, []]);
        await time.advance(entered + 6 - scene.world.currentTick);
        expect(caveRunOf(self())!.wave).toBe(1);
        expect(await chatbox()).toContain("You're on your own now JalYt");
        expect(monsters().map(({ key }) => key)).toEqual(['rs:tz_kih:2734']);
    }, 120_000);

    it('is run into by the way recorded, across and round the rocks', async () => {
        self().settings.runEnabled = true;
        await goIn();
        const way: string[] = [];
        for (let tick = 0; tick < 11; tick++) {
            way.push(at().join());
            await time.advance(1);
        }
        // OSRS recording 3276, t19677 to 19685, nobody's click among them; the ten others alike until theirs
        const recorded = [
            '2411,5114',
            '2409,5112',
            '2407,5110',
            '2405,5108',
            '2404,5106',
            '2404,5104',
            '2402,5102',
            '2400,5100',
            '2400,5098',
        ];
        const sets = way.indexOf(recorded[0]);
        expect([0, 1]).toContain(sets);
        expect(way.slice(sets, sets + recorded.length)).toEqual(recorded);
    }, 120_000);

    it('sends its 63 waves, and TzTok-Jad dead pays the cape and 8,032 TokKul', async () => {
        await goIn();
        const { start } = caveRunOf(self())!;
        const jingle = jest.spyOn(self().music, 'jingle');
        for (let wave = 1; wave <= LAST_WAVE; wave++) {
            await fightTo(wave);
            const places = placesOf(start, wave);
            const came = monsters().map(npc => `${npc.key}@${npc.initialPosition.x},${npc.initialPosition.y}`);
            expect(came.sort()).toEqual(
                monstersOf(wave)
                    .map((key, index) => `${key}@${places[index].x},${places[index].y}`)
                    .sort(),
            );
        }
        // With every wave but the first, and twice for the last one done (OSRS, rsprox 552: 64)
        const forWaves = () => jingle.mock.calls.filter(([key]) => key === 'rs:jingle_76').length;
        expect(forWaves()).toBe(LAST_WAVE - 1);
        await time.advance(1);
        expect(await chatbox()).toContain('Look out, here comes TzTok-Jad!');
        const [jad] = monsters();
        dealDamage(jad, { damage: 1000, source: self() });
        for (let tick = 0; tick < 14 && caveRunOf(self()); tick++) {
            self().skills.setLevel('hitpoints', 5000);
            await time.advance(1);
        }
        expect(caveRunOf(self())).toBeUndefined();
        expect(outside()).toBe(true);
        await time.advance(2);
        expect([tokkul(), self().inventory.amount(gameId('rs:fire_cape'))]).toEqual([8032, 1]);
        expect(await chatbox()).toContain('You even defeated TzTok-Jad, I am most impressed!');
        await time.advance(4);
        expect(forWaves()).toBe(LAST_WAVE + 1);
    }, 600_000);

    it('lets one out by the way one came, paid for how far one came', async () => {
        await goIn();
        await fightTo(3);
        self().teleport(self().position.copy().setX(2412).setY(5116), true, true);
        await time.advance(2);
        const wayOut = (await player.look(6)).entities.find(({ type, id }) => type === 'object' && id === WAY_OUT)!;
        await player.click(wayOut.ref, 'Enter');
        for (let tick = 0; tick < 8 && caveRunOf(self()); tick++) {
            await time.advance(1);
        }
        expect(outside()).toBe(true);
        await time.advance(2);
        // The third wave, times one more
        expect(tokkul()).toBe(12);
        expect(await chatbox()).toContain('Well done in the cave, here take TokKul as reward.');
    }, 240_000);

    it("leaves a shot in the air behind as one goes out, and Mej-Jal's words stay", async () => {
        await goIn();
        await fightTo(3);
        self().teleport(self().position.copy().setX(2412).setY(5116), true, true);
        await time.advance(2);
        self().settings.autoRetaliateEnabled = true;
        const [archer] = monsters();
        const wayOut = (await player.look(6)).entities.find(({ type, id }) => type === 'object' && id === WAY_OUT)!;
        await player.click(wayOut.ref, 'Enter');
        for (let tick = 0; tick < 8 && caveRunOf(self()); tick++) {
            queueHit(self(), { source: archer, damage: 7, kind: 'hit', combatType: 'ranged', delay: 3 });
            await time.advance(1);
        }
        expect(outside()).toBe(true);
        const left = hitpointsOf(self());
        await time.advance(5);
        self().settings.autoRetaliateEnabled = false;
        expect(hitpointsOf(self())).toBeGreaterThanOrEqual(left);
        expect(await chatbox()).toContain('Well done in the cave, here take TokKul as reward.');
    }, 240_000);

    it('pauses for one who asks to log out, refuses it to one who has just fought, and goes on where they stood', async () => {
        await goIn();
        await fightTo(4);
        const { start } = caveRunOf(self())!;
        await player.openTab(LOGOUT_TAB);
        await time.advance(1);
        await player.click(LOGOUT);
        await time.advance(2);
        expect(await said()).toEqual(
            expect.arrayContaining([
                'paused after this wave.',
                '- Clicking logout BEFORE finishing this wave will log you out without',
                '- Clicking logout AFTER finishing this wave will log you out and save',
            ]),
        );
        expect(await said()).not.toContain(NOT_YET);
        dealDamage(self(), { damage: 1, source: monsters()[0] });
        await time.advance(1);
        await clear();
        // Tried by itself as the wave ended, and refused; and no other comes
        await time.advance(2);
        expect(await said()).toContain(NOT_YET);
        await time.advance(25);
        expect([caveRunOf(self())!.wave, monsters()]).toEqual([4, []]);

        const stood = at();
        await player.click(LOGOUT);
        await time.advance(3);
        expect(scene.world.findPlayer(scene.username)).toBeFalsy();
        await scene.login(time);
        expect(at()).toEqual(stood);
        expect(await chatbox()).toContain("You're on your own now JalYt");
        for (let tick = 0; tick < 6 && caveRunOf(self())!.wave < 5; tick++) {
            await time.advance(1);
        }
        expect(caveRunOf(self())).toMatchObject({ start, wave: 5 });
        expect(monsters()).toHaveLength(monstersOf(5).length);
    }, 300_000);

    it('keeps nothing of the run of one who clicks twice within a wave', async () => {
        await goIn();
        await fightTo(1);
        await player.openTab(LOGOUT_TAB);
        await time.advance(1);
        await player.click(LOGOUT);
        await time.advance(1);
        expect(self()).toBeTruthy();
        await player.click(LOGOUT);
        await time.advance(3);
        expect(scene.world.findPlayer(scene.username)).toBeFalsy();
        await scene.login(time);
        expect(caveRunOf(self())).toBeUndefined();
        expect(outside()).toBe(true);
    }, 300_000);

    it('has one whose server stopped, or whose window closed, begin the wave anew', async () => {
        await goIn();
        await fightTo(3);
        const { start } = caveRunOf(self())!;
        const came = monsters().map(({ key }) => key);
        // As a server that stops does with everybody, and a lost connection with one whom no fight holds
        self().logout();
        await scene.login(time);
        for (let tick = 0; tick < 6 && caveRunOf(self())!.wave < 3; tick++) {
            await time.advance(1);
        }
        expect(caveRunOf(self())).toMatchObject({ start, wave: 3, wavesDone: 2 });
        expect(monsters().map(({ key }) => key)).toEqual(came);
    }, 300_000);

    it('sends the two a Tz-Kek falls into after one who shot it from across the cave, and who waits there', async () => {
        await goIn();
        await fightTo(3);
        const [kek] = monsters();
        expect(kek.key.startsWith('rs:tz_kek')).toBe(true);
        /** Whether a monster gets from the one tile to the other, going straight at it as they do. */
        const comesStraight = (from: Position, to: Position): boolean => {
            for (let at = from, steps = 0; steps < 60; steps++) {
                if (Math.abs(at.x - to.x) + Math.abs(at.y - to.y) <= 1) {
                    return true;
                }
                const next = self().pathfinding.naiveStep(at, to);
                if (!next) {
                    return false;
                }
                at = next;
            }
            return false;
        };
        const farOff: Position[] = [];
        for (let dx = -26; dx <= 26; dx++) {
            for (let dy = -26; dy <= 26; dy++) {
                const tile = new Position(kek.position.x + dx, kek.position.y + dy, 0);
                if (Math.max(Math.abs(dx), Math.abs(dy)) >= 22 && canStandAt(self().instance, tile) && comesStraight(kek.position, tile)) {
                    farOff.push(tile);
                }
            }
        }
        const stands = farOff[0];
        expect(stands).toBeDefined();
        self().teleport(stands.copy(), true, true);
        dealDamage(kek, { damage: 1000, source: self() });

        const small = () => monsters().filter(({ key }) => key === SMALL_TZ_KEK);
        const apart = (npc: Npc) => Math.max(Math.abs(npc.position.x - stands.x), Math.abs(npc.position.y - stands.y));
        for (let tick = 0; tick < 12 && small().length < 2; tick++) {
            await time.advance(1);
        }
        const [one, other] = small();
        // Further than a monster turned on somebody follows of itself (TURN_LEASH)
        expect(Math.min(apart(one), apart(other))).toBeGreaterThan(16);
        const until = async (done: () => boolean): Promise<void> => {
            for (let tick = 0; tick < 40 && !done(); tick++) {
                self().skills.setLevel('hitpoints', 5000);
                await time.advance(1);
            }
            expect(done()).toBe(true);
        };
        // They go straight at one and not round each other: the second may have to wait behind the first, and comes as that is dead
        await until(() => small().every(npc => apart(npc) <= 2) && small().some(npc => apart(npc) === 1));
        const [first] = small().filter(npc => apart(npc) === 1);
        const second = first === one ? other : one;
        dealDamage(first, { damage: 1000, source: self() });
        await until(() => apart(second) === 1);
        expect(at()).toEqual([stands.x, stands.y]);
        expect(caveRunOf(self())!.wave).toBe(3);
    }, 300_000);

    it('takes nothing from one whom the server stops as they die, and pays them as they come back', async () => {
        await goIn();
        await fightTo(3);
        dealDamage(self(), { damage: 5000, source: monsters()[0] });
        await time.advance(1);
        expect(isDying(self())).toBe(true);
        self().logout();
        await scene.login(time);
        await time.advance(6);
        expect(caveRunOf(self())).toBeUndefined();
        expect([outside(), isDying(self()), self().inventory.has(SWORD), tokkul()]).toEqual([true, false, true, 12]);
    }, 300_000);

    // Jad is gone seven ticks after the last blow, and they are taken out three later: a death takes seven
    it.each([4, 8])(
        'takes nothing from one who falls %i ticks after he has beaten TzTok-Jad, and pays him the cape',
        async after => {
            await goIn();
            await fightTo(1);
            caveRunOf(self())!.wave = LAST_WAVE - 1;
            await fightTo(LAST_WAVE);
            dealDamage(monsters().find(({ key }) => key === JAD)!, { damage: 1000, source: self() });
            await time.advance(after);
            dealDamage(self(), { damage: 5000, unowned: true, atOnce: true });
            await time.advance(1);
            expect(isDying(self())).toBe(true);
            for (let tick = 0; tick < 20 && caveRunOf(self()); tick++) {
                await time.advance(1);
            }
            await time.advance(6);
            expect([caveRunOf(self()), outside(), isDying(self())]).toEqual([undefined, true, false]);
            expect([self().inventory.has(SWORD), tokkul(), self().inventory.amount(gameId('rs:fire_cape'))]).toEqual([true, 8032, 1]);
        },
        300_000,
    );

    it('lays the cape at the feet of one who has no room for it, outside', async () => {
        await goIn();
        await fightTo(1);
        self().inventory.items.forEach((item, slot) => !item && self().inventory.set(slot, { itemId: SWORD, amount: 1 }));
        caveRunOf(self())!.wave = LAST_WAVE - 1;
        await fightTo(LAST_WAVE);
        dealDamage(monsters().find(({ key }) => key === JAD)!, { damage: 1000, source: self() });
        for (let tick = 0; tick < 14 && caveRunOf(self()); tick++) {
            self().skills.setLevel('hitpoints', 5000);
            await time.advance(1);
        }
        await time.advance(3);
        expect(outside()).toBe(true);
        const ground = (await player.look(3)).groundItems.map(({ id }) => id);
        expect(ground).toEqual(expect.arrayContaining([gameId('rs:fire_cape'), gameId('rs:tokkul')]));
    }, 300_000);

    it('takes nothing from one who dies in it, and has a word for one who never passed the first wave', async () => {
        await goIn();
        await fightTo(1);
        dealDamage(self(), { damage: 5000, source: monsters()[0] });
        for (let tick = 0; tick < 10 && caveRunOf(self()); tick++) {
            await time.advance(1);
        }
        await time.advance(1);
        expect(outside()).toBe(true);
        expect([self().inventory.has(SWORD), tokkul()]).toEqual([true, 0]);
        expect(await said()).toContain('You have been defeated!');
        expect((await said()).filter(line => /you are dead/i.test(line))).toEqual([]);
        expect(await chatbox()).toContain('Well I suppose you tried... better luck next time.');
    }, 240_000);
});
