import { gameId } from '@engine/config/item-keys';
import { getVarbitMorphIndex } from '@engine/util/varbits';
import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { combatStateOf, hitpointsOf, isDying, maxHitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import * as creatures from '@plugins/minigames/pest-control/creatures';
import { type CreatureKind, tilesApart } from '@plugins/minigames/pest-control/data';
import { type PestControlGame, gameOf } from '@plugins/minigames/pest-control/game';
import { pointsOf } from '@plugins/minigames/pest-control/points';
import { serverConfig } from '@server/game/game-server';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';
import { SentToPlayer } from './util/sent';
import { walkOnFoot } from './util/walk-on-foot';

/**
 * Pest Control with one player, whom this server lets sail alone, on foot and by clicks: aboard the lander and off it, the island and what
 * comes out of its portals, a gate, a blow, a repair, a tower, a death, the portals destroyed for a point and coins, a game that ends over
 * a fallen player, and one lost with the Void Knight.
 *
 * What comes out of the portals is spinners, who stay beside them, until something is to be fought, for a gate that a ravager has torn down
 * opens for nobody; and ravagers from the first portal's fall on, for two shooters that hunt a player of 70 hitpoints without armour kill them.
 *
 * By hand is what would take minutes: a portal's or the knight's hitpoints brought down, a barricade broken, and the player struck dead; and
 * the knight is kept whole while other things are looked at, for one player does not keep the creatures from him.
 */
describe('Pest Control', () => {
    const anyCreature = creatures.nextCreature;
    const OUTSIDE = { x: 2657, y: 2639 };
    const LANDER = '2661,2639';
    const DEPARTURE = 500;
    /** What puts a cross over each portal on the game's screen. */
    const CROSSES = [2226, 2227, 2228, 2229];
    const Id = { GANGPLANK: 14315, SHIP_LADDER: 14314, TOWER_LADDER: 14296, GATE: 14233, BROKEN_BARRICADE: 14230 };
    const Sound = { GATE_OPENS: 67, HAMMER: 1728, PORTAL_HIT: 1727 };
    const INVENTORY_TAB = 3;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let chat: Conversation;
    let sent: SentToPlayer;

    const self = () => scene.world.findPlayer(scene.username)!;
    const at = () => `${self().position.x},${self().position.y}`;
    const game = (): PestControlGame => gameOf(self())!;
    const held = (key: string): number => self().inventory.amount(gameId(key));
    const heard = (): number[] => sent.sounds.map(({ id }) => id);
    const overlay = async () => ((await player.interfaces()).widgets.walkable ?? []).filter(({ text }) => text).map(({ text }) => text);
    const lines = async () => (await player.look()).chat.map(({ text }) => text);
    const until = async (what: string, done: () => boolean, most = 30): Promise<void> => {
        for (let ticks = 0; ticks < most && !done(); ticks++) {
            await time.advance(1);
        }
        if (!done()) {
            throw new Error(`${what}: not within ${most} ticks; the player stands at ${at()}`);
        }
    };
    /** Clicks an option of the nearest thing with this id, as it is offered. */
    const use = async (id: number, option: string): Promise<void> => {
        const things = (await player.look(12)).entities.filter(entity => entity.type === 'object' && entity.id === id);
        const [thing] = things.sort((one, other) => tilesApart(one.at, self().position) - tilesApart(other.at, self().position));
        if (!thing) {
            throw new Error(`No ${id} is seen from ${at()}`);
        }
        await clickInView(player, time, thing.ref, option);
    };
    const keepTheKnight = (): void => setHitpoints(game().voidKnight, maxHitpointsOf(game().voidKnight));
    const attack = (npc: Npc): Promise<void> => clickInView(player, time, `npc:${npc.worldIndex}`, 'Attack');
    const board = async () => {
        await walkOnFoot(player, time, OUTSIDE);
        await use(Id.GANGPLANK, 'Cross');
        await until('aboard', () => at() === LANDER);
        await time.advance(1);
    };
    const readOn = async (text: string) => {
        await chat.until(text, 20);
        await time.advance(1);
        await chat.click('Click here to continue');
    };
    const sail = async () => {
        await board();
        await until('sailing', () => gameOf(self()) !== undefined, DEPARTURE + 5);
        await readOn('You must defend the Void Knight while the portals are unsummoned.');
    };
    const next = jest.spyOn(creatures, 'nextCreature');
    /** Has nothing but this come out of the portals, and what is on the island gone. */
    const lets = (kind: CreatureKind, npc: string, huntsPlayers = false): void => {
        next.mockReturnValue({ kind, strength: 0, npc, huntsPlayers });
        clearTheIsland();
    };
    const clearTheIsland = (): void => {
        for (const { npc } of gameOf(self())?.living() ?? []) {
            dealDamage(npc, { damage: hitpointsOf(npc) });
        }
    };
    const destroyPortals = (): void => {
        for (const portal of game().portalsLeft()) {
            dealDamage(portal, { damage: hitpointsOf(portal), source: self() });
        }
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 105, leaveOutNpcSpawns: [] });
        serverConfig.pestControlMinimumPlayers = 1;
        scene.placePlayer({
            at: OUTSIDE,
            inventory: [gameId('rs:rune_scimitar'), gameId('rs:hammer'), gameId('rs:logs'), gameId('rs:logs')],
        });
        ({ player, time } = await scene.begin());
        for (const skill of ['attack', 'strength', 'defence', 'hitpoints'] as const) {
            self().skills.setExp(skill, self().skills.getExpForLevel(70));
            self().skills.setLevel(skill, 70);
        }
        chat = new Conversation(player, time);
        sent = new SentToPlayer(self(), scene.world);
        await time.advance(2);
        await player.openTab(INVENTORY_TAB);
        await player.click('item:0', 'Wield');
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        next.mockRestore();
        await scene.destroy();
    });

    it('has a squire before the lander who calls for players and explains it', async () => {
        const squire = scene.world.npcList.find((npc): npc is Npc => npc?.key === 'rs:squire:3802')!;
        const called = jest.spyOn(squire, 'say');
        await time.advance(76);
        expect(called.mock.calls).toEqual([['Come on, we need more recruits!']]);
        await clickInView(player, time, `npc:${squire.worldIndex}`, 'Talk-to');
        expect(await talkThrough(player, time, ["What's going on here?"])).toContain(
            'Simple. We send a lander out every few minutes, however we need at least 1 volunteers',
        );
    }, 120_000);

    it('takes who boards the lander, tells them how long it waits, and lets them off again', async () => {
        await board();
        expect(await lines()).toContain('You board the lander.');
        expect(await overlay()).toEqual(
            expect.arrayContaining(['Next Departure: 5 min', 'Players Ready: 1', '(Need 1 to 25 players)', 'Points: 0']),
        );
        await use(Id.SHIP_LADDER, 'Climb');
        await until('ashore', () => at() === `${OUTSIDE.x},${OUTSIDE.y}`);
        await time.advance(1);
        expect(await overlay()).toEqual([]);
    }, 120_000);

    it('sails after five minutes, and the Squire says what is wanted', async () => {
        lets('spinner', 'rs:spinner');
        await sail();
        expect(self().position.x).toBeGreaterThanOrEqual(2656);
        expect(self().position.x).toBeLessThanOrEqual(2659);
        expect(await overlay()).toEqual(expect.arrayContaining(['20 Min', '200']));
    }, 200_000);

    it('has gates that open with a click, and are heard', async () => {
        await walkOnFoot(player, time, { x: 2657, y: 2587 });
        sent.sounds.length = 0;
        await use(Id.GATE, 'Open');
        await until('the gate', () => !game().defences.isShutGate({ x: 2656, y: 2585 }));
        await time.advance(1);
        expect(heard()).toContain(Sound.GATE_OPENS);
        await walkOnFoot(player, time, { x: 2657, y: 2583 });
    }, 200_000);

    it('has towers that are climbed by their ladders, up and down', async () => {
        await walkOnFoot(player, time, { x: 2666, y: 2587 });
        await use(Id.TOWER_LADDER, 'Climb');
        await until('up', () => at() === '2666,2585');
        await time.advance(1);
        await use(Id.TOWER_LADDER, 'Climb');
        await until('down', () => at() === '2666,2587');
    }, 200_000);

    it('has portals that let out no more than five creatures for the one player, and blows on them count', async () => {
        clearTheIsland();
        next.mockReset();
        next.mockImplementation(anyCreature);
        await time.advance(2);
        await until('something to fight', () => game().living().length > 0);
        expect(game().living().length).toBeLessThanOrEqual(5);
        // The strip is written once a tick, before that tick's blows: in every tick it shows the count of the one before
        const stripFollows = async (ticks: number): Promise<void> => {
            for (let tick = 0; tick < ticks; tick++) {
                const counted = String(game().damageOf(self()));
                await time.advance(1);
                const [, , shown] = await overlay();
                expect(shown).toBe(counted);
            }
        };
        for (let tries = 0; tries < 8 && game().damageOf(self()) === 0; tries++) {
            keepTheKnight();
            const [nearest] = game()
                .living()
                .map(({ npc }) => npc)
                .sort((one, other) => tilesApart(one.position, self().position) - tilesApart(other.position, self().position));
            if (nearest) {
                await walkOnFoot(player, time, nearest.position, 6).catch(() => undefined);
                await attack(nearest).catch(() => undefined);
            }
            await stripFollows(12);
        }
        expect(game().damageOf(self())).toBeGreaterThan(0);
        // And the last blow of the fight stands on it a tick on
        await stripFollows(1);
    }, 400_000);

    it('has its defences mended with a log and a hammer, for five', async () => {
        const place = { x: 2676, y: 2585 };
        // Left alive, what was fought before has the player strike back once they stand there, and follow it away
        lets('spinner', 'rs:spinner');
        keepTheKnight();
        await walkOnFoot(player, time, place, 2);
        game().defences.strike(place);
        await time.advance(1);
        // The ruin is there to be seen, where it stood
        const ruin = (await player.look(6)).entities.find(
            ({ type, id, at }) => type === 'object' && id === Id.BROKEN_BARRICADE && at.x === place.x && at.y === place.y,
        )!;
        expect(ruin).toBeDefined();
        const [logs, damage] = [held('rs:logs'), game().damageOf(self())];
        sent.sounds.length = 0;
        await clickInView(player, time, ruin.ref, 'Repair');
        await until('the log', () => held('rs:logs') < logs);
        expect(game().damageOf(self()) - damage).toBeGreaterThanOrEqual(5);
        expect(heard()).toContain(Sound.HAMMER);
    }, 300_000);

    it('brings a player who dies back to the lander with all they had', async () => {
        keepTheKnight();
        dealDamage(self(), { damage: 99 });
        await time.advance(10);
        expect(isDying(self())).toBe(false);
        expect(gameOf(self())).toBeDefined();
        expect(held('rs:hammer')).toBe(1);
        expect(self().position.y).toBeGreaterThan(2600);
    });

    it('is won with the last portal, for a point and coins', async () => {
        const coins = held('rs:coins');
        lets('ravager', 'rs:ravager');
        keepTheKnight();
        const [first] = game().portalsLeft();
        await walkOnFoot(player, time, { x: first.position.x + 1, y: first.position.y + 1 }, 4);
        setHitpoints(first, 1);
        setHitpoints(game().voidKnight, 100);
        sent.sounds.length = 0;
        await attack(first);
        await until('the first portal', () => game().portalsLeft().length === 3, 60);
        await time.advance(2);
        expect(heard()).toContain(Sound.PORTAL_HIT);
        // Sixty for the portal, less what he was struck for meanwhile
        expect(hitpointsOf(game().voidKnight)).toBeGreaterThan(100);
        expect(CROSSES.map(varbit => getVarbitMorphIndex(varbit, self().metadata.configs)).filter(crossed => crossed === 1)).toHaveLength(
            1,
        );
        destroyPortals();
        await time.advance(4);
        expect(gameOf(self())).toBeUndefined();
        expect(self().position).toMatchObject(OUTSIDE);
        await readOn("We've awarded you one Void Knight Commendation point.");
        expect(pointsOf(self())).toBe(1);
        expect(held('rs:coins') - coins).toBe(self().skills.getCombatLevel() * 10);
    }, 400_000);

    it('costs one who is falling as it ends neither their things nor their point', async () => {
        await sail();
        dealDamage(self(), { damage: 99 });
        await time.advance(1);
        expect(isDying(self())).toBe(true);
        destroyPortals();
        await time.advance(12);
        expect(gameOf(self())).toBeUndefined();
        expect(isDying(self())).toBe(false);
        expect(self().position).toMatchObject(OUTSIDE);
        expect([held('rs:hammer'), self().getEquippedItem('main_hand')?.itemId]).toEqual([1, gameId('rs:rune_scimitar')]);
        expect(pointsOf(self())).toBe(2);
    }, 300_000);

    it('is left with a word to the Squire', async () => {
        await sail();
        const squire = scene.world.npcList.find(npc => npc?.key === 'rs:squire:3781' && npc.instance === game().instance)!;
        await clickInView(player, time, `npc:${squire.worldIndex}`, 'Talk-to');
        expect(await talkThrough(player, time, ['I want to leave.'])).toContain('Away you go then, the lander will take you back.');
        await time.advance(2);
        expect(gameOf(self())).toBeUndefined();
        expect(self().position).toMatchObject(OUTSIDE);
    }, 300_000);

    it('has shooters of two looks: the one is after players who never struck it, the other after the Void Knight', async () => {
        const NEAR = 6;
        const near = (key: string): Npc[] =>
            game()
                .living()
                .map(({ npc }) => npc)
                .filter(npc => npc.key === key && tilesApart(npc.position, self().position) <= NEAR);
        const isAfter = (npc: Npc, whom: Actor): boolean => combatStateOf(npc).target === whom;
        lets('torcher', 'rs:torcher:3753');
        await sail();
        // By hand: to a portal is a walk of half a minute, and they are not to be met on the way
        const [{ position }] = game().portalsLeft();
        self().teleport(new Position(position.x + 5, position.y + 1), true, true);
        await until('one of the second look', () => near('rs:torcher:3753').length > 0, 60);
        const [passer] = near('rs:torcher:3753');
        await until('it is after the knight', () => isAfter(passer, game().voidKnight), 4);
        for (let tick = 0; tick < 6; tick++) {
            keepTheKnight();
            expect(isAfter(passer, self())).toBe(false);
            await time.advance(1);
        }
        lets('torcher', 'rs:torcher', true);
        await until('one of the first look', () => near('rs:torcher').length > 0, 60);
        const [hunter] = near('rs:torcher');
        await until('it is after the player', () => isAfter(hunter, self()), 4);
        expect(game().damageOf(self())).toBe(0);

        // The game ends with a bolt of its in the air: it is lost, and the Squire's words stay until they are read
        const [points, whole] = [pointsOf(self()), maxHitpointsOf(self())];
        dealDamage(self(), { damage: 5, source: hunter, delay: 4 });
        destroyPortals();
        await time.advance(6);
        expect(gameOf(self())).toBeUndefined();
        expect(hitpointsOf(self())).toBe(whole);
        await readOn("We've awarded you one Void Knight Commendation point.");
        expect(pointsOf(self())).toBe(points + 1);
        lets('ravager', 'rs:ravager');
    }, 300_000);

    it('is lost with the Void Knight', async () => {
        const points = pointsOf(self());
        await sail();
        dealDamage(game().voidKnight, { damage: 200 });
        await time.advance(4);
        expect(self().position).toMatchObject(OUTSIDE);
        await readOn('The Void Knight was killed, another of our Order has fallen and that Island is lost.');
        expect(pointsOf(self())).toBe(points);
    }, 300_000);

    it.each([
        ['in the game', false],
        ['as it has just ended', true],
    ])(
        'takes nothing from one whom the server stops as they fall, %s',
        async (_, hasEnded) => {
            await sail();
            dealDamage(self(), { damage: 99 });
            await time.advance(1);
            if (hasEnded) {
                game().end('lost');
                await time.advance(1);
            }
            expect([isDying(self()), gameOf(self()) === undefined]).toEqual([true, hasEnded]);
            // As a server that stops does with everybody
            self().logout();
            await scene.login(time);
            await time.advance(12);
            expect(isDying(self())).toBe(false);
            expect(self().position).toMatchObject(OUTSIDE);
            expect([held('rs:hammer'), self().getEquippedItem('main_hand')?.itemId]).toEqual([1, gameId('rs:rune_scimitar')]);
        },
        300_000,
    );
});
