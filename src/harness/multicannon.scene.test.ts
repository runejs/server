import { gameId } from '@engine/config/item-keys';
import { questMap } from '@engine/plugins/loader';
import type { Npc } from '@engine/world/actor/npc';
import { Quest } from '@engine/world/actor/player/quest';
import { canStandAt, tileFlagsIn } from '@engine/world/map/standing';
import { Position } from '@engine/world/position';
import type { World } from '@engine/world/world';
import { inMultiwayArea } from '@plugins/combat/core/areas';
import { setHitpoints } from '@plugins/combat/core/combat-state';
import { die } from '@plugins/combat/core/death';
import { dealDamage } from '@plugins/combat/core/hits';
import { QUEST, STANDS_TICKS, ballsIn, cannonOf, partsOut } from '@plugins/combat/multicannon/multicannon';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { placeBystander } from './util/bystander';
import { clickInView } from './util/click-in-view';

/**
 * The dwarf multicannon (combat/multicannon), put together, loaded and fired by the clicks a player makes, on the open beach by Rellekka,
 * which is multi-way; and Nulodion, who gives another for one that is lost.
 */
const BEACH = { x: 2718, y: 3724 };
const BY_NULODION = { x: 3011, y: 3452 };
const PARTS = ['rs:cannon_base', 'rs:cannon_stand', 'rs:cannon_barrels', 'rs:cannon_furnace'].map(gameId);
const [BASE, STAND, BARRELS, FURNACE] = PARTS;
const BALL = gameId('rs:cannonball');
const [CANNON, ON_ITS_BASE] = [6, 7];
/** Its line in the quest tab. */
const QUEST_LINE = 56;
const TURN_SOUND = 2877;
/** Open country where only two may fight: the first nine tiles by nine with nothing on them, from Lumbridge's swamp on north. */
const OPEN = 9;
const lonelyField = (world: World): Position => {
    for (let x = 3200; x < 3300; x += 3) {
        for (let y = 3160; y < 3300; y += 3) {
            const tiles = Array.from({ length: OPEN ** 2 }, (_, i) => new Position(x + (i % OPEN), y + Math.floor(i / OPEN)));
            if (
                !tiles.some(inMultiwayArea) &&
                tiles.every(tile => canStandAt(world.globalInstance, tile) && tileFlagsIn(world.globalInstance, tile.x, tile.y, 0) === 0)
            ) {
                return new Position(x + 4, y + 4);
            }
        }
    }
    throw new Error('No open country found.');
};
const FIRE_SOUND = 1667;

describe('the dwarf multicannon', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const at = (): [number, number] => [self().position.x, self().position.y];
    const said = async (): Promise<string[]> => (await player.look(1)).chat.map(({ text }) => text);
    const held = (item: number): number => self().inventory.amount(item);

    const begin = async (
        where: { x: number; y: number },
        inventory: (number | { itemId: number; amount: number })[],
        questDone = true,
    ): Promise<void> => {
        scene = await Scene.create({ seed: 377, leaveOutNpcSpawns: [] });
        if (questDone) {
            // Stands in for the quest until the server has it
            questMap[QUEST] = new Quest({
                id: QUEST,
                questTabId: QUEST_LINE,
                name: 'Dwarf Cannon',
                points: 1,
                journalHandler: { complete: 'Done.' },
                onComplete: { questCompleteWidget: { rewardText: [] } },
            });
        }
        const skills = { attack: 99, strength: 99, ranged: 1, hitpoints: 99, defence: 99 };
        const quests: Record<string, 'complete'> = questDone ? { [QUEST]: 'complete' } : {};
        scene.placePlayer({ at: where, skills, inventory, quests, settings: { autoRetaliateEnabled: false } });
        ({ player, time } = await scene.begin());
        // Whoever lives here would be shot at too
        scene.world.npcList
            .filter(npc => npc?.exists && npc.position.withinInteractionDistance(self().position, 40))
            .forEach(npc => {
                if (npc.key !== 'rs:nulodion') {
                    npc.despawn();
                }
            });
        await time.advance(1);
    };
    const until = async (done: () => boolean, ticks = 12): Promise<void> => {
        for (let tick = 0; tick < ticks && !done(); tick++) {
            await time.advance(1);
        }
        expect(done()).toBe(true);
    };
    const clickItem = async (item: number, option: string): Promise<void> => {
        await player.click(`item:${self().inventory.findIndex(item)}`, option);
    };
    const refOf = async (id: number): Promise<string> =>
        (await player.look(8)).entities.find(entity => entity.type === 'object' && entity.id === id)!.ref;
    const add = async (item: number, on: number, done: () => boolean): Promise<void> => {
        await clickItem(item, 'Use');
        await time.advance(1);
        await clickInView(player, time, await refOf(on), 'Use');
        await until(done);
    };
    const setUp = async (): Promise<void> => {
        await clickItem(BASE, 'Set-up');
        await until(() => partsOut(self()) === 1);
        await add(STAND, ON_ITS_BASE, () => partsOut(self()) === 2);
        await add(BARRELS, 8, () => partsOut(self()) === 3);
        await add(FURNACE, 9, () => partsOut(self()) === 4);
    };
    const clickCannon = async (option: string): Promise<void> => {
        await clickInView(player, time, await refOf(CANNON), option);
    };
    const beside = (dx: number, dy: number, key = 'rs:hill_giant'): Promise<Npc> =>
        scene.world.spawnNpc(
            key,
            self()
                .position.copy()
                .setX(BEACH.x + dx)
                .setY(BEACH.y + dy),
            'SOUTH',
            0,
            null,
            { respawn: false },
        );

    afterEach(async () => {
        delete questMap[QUEST];
        await scene.destroy();
    });

    it("is nobody's to set up or buy while the server has no Dwarf Cannon quest", async () => {
        await begin(BY_NULODION, [BASE], false);
        await clickItem(BASE, 'Set-up');
        await time.advance(3);
        expect(await said()).toContain('You need to complete the Dwarf Cannon quest.');
        const nulodion = (await player.look(6)).entities.find(({ type, name }) => type === 'npc' && name === 'Nulodion')!;
        await player.click(nulodion.ref, 'Trade');
        await time.advance(6);
        expect(await said()).toContain("The dwarf doesn't seem interested in trading.");
        expect([partsOut(self()), held(BASE), self().interfaceState.widgetSlots.screen ?? null]).toEqual([0, 1, null]);
    }, 240_000);

    it('is laid out a part at a time, loaded, fired all round, emptied, and picked up again', async () => {
        await begin(BEACH, [...PARTS, { itemId: BALL, amount: 34 }]);
        await setUp();
        // It stands where its owner stood, who has stepped back two tiles
        expect(cannonOf(self())!.at).toMatchObject({ x: BEACH.x - 1, y: BEACH.y - 1 });
        expect(Math.max(Math.abs(at()[0] - BEACH.x), Math.abs(at()[1] - BEACH.y))).toBeGreaterThanOrEqual(2);
        expect(await said()).toEqual(
            expect.arrayContaining([
                'You place the cannon base on the ground.',
                'You add the stand.',
                'You add the barrels.',
                'You add the furnace.',
            ]),
        );
        await clickCannon('Fire');
        await time.advance(3);
        expect(await said()).toContain('Your cannon is out of ammo!');

        await add(BALL, CANNON, () => ballsIn(self()) > 0);
        expect([ballsIn(self()), held(BALL)]).toEqual([30, 4]);
        expect(await said()).toContain('You load the cannon with 30 cannonballs.');

        const [north, east] = [await beside(0, 5), await beside(7, 0)];
        const giants = [north, east];
        const ranged = self().skills.ranged.exp;
        // Each ball is sent to a giant's own tile, the south-west of its four (OSRS until June 2025)
        const balls: boolean[] = [];
        const sends = self().outgoingPackets.sendProjectile.bind(self().outgoingPackets);
        jest.spyOn(self().outgoingPackets, 'sendProjectile').mockImplementation((from, dx, dy, ...rest) => {
            const [x, y] = [from.x + dx, from.y + dy];
            balls.push(giants.some(({ position }) => position.x === x && position.y === y));
            sends(from, dx, dy, ...rest);
        });
        await clickCannon('Fire');
        // What was shot in the click's own ticks is not counted
        const loaded = ballsIn(self());
        const fires = (observations: Observation[]): number =>
            observations.filter(({ type, soundId }) => type === 'message.PlaySoundAtPosition' && Number(soundId) === FIRE_SOUND).length;
        let shots = 0;
        balls.length = 0;
        const seen: Observation[] = [];
        for (let tick = 0; tick < 42; tick++) {
            for (const giant of giants.filter(({ exists }) => exists)) {
                setHitpoints(giant, 35);
                // Held where they stand: the player stepped back to a tile of chance, and struck from beyond their range they run off, out of the squares it sees
                giant.freeze(2);
            }
            self().skills.setLevel('hitpoints', 99);
            const { observations } = await time.advance(1);
            seen.push(...observations);
            // A cannon shoots behind the tick's updates, so each shot is heard in the next tick: that of the first is a shot from before
            if (tick > 0) shots += fires(observations);
        }
        const spent = loaded - ballsIn(self());
        const sent = [...balls];
        shots += fires((await time.advance(1)).observations);
        const heard = (id: number) => seen.filter(({ type, soundId }) => type === 'message.PlaySoundAtPosition' && Number(soundId) === id);
        // It turns every tick, and shoots at each of the two but once a round
        expect(heard(TURN_SOUND).length).toBeGreaterThan(36);
        expect(shots).toBeGreaterThanOrEqual(7);
        expect(spent).toBe(shots);
        expect([sent.length, sent.every(Boolean)]).toEqual([shots, true]);
        const hits = seen.filter(({ type, index }) => type === 'npc.hit' && giants.some(giant => giant.worldIndex === index));
        expect(new Set(hits.map(({ index }) => index)).size).toBe(2);
        expect(Math.max(...hits.map(({ damage }) => Number(damage)))).toBeGreaterThan(9);
        expect(Math.max(...hits.map(({ damage }) => Number(damage)))).toBeLessThanOrEqual(30);
        expect(self().skills.ranged.exp).toBeGreaterThan(ranged);

        await clickCannon('Fire');
        await time.advance(2);
        expect(await said()).toContain('Your cannon is already firing.');
        giants.forEach(giant => giant.despawn());
        const left = ballsIn(self());
        await clickCannon('Pick-up');
        await until(() => partsOut(self()) === 0);
        expect(PARTS.map(held)).toEqual([1, 1, 1, 1]);
        expect([held(BALL), ballsIn(self()), cannonOf(self())]).toEqual([4 + left, 0, undefined]);
        await time.advance(2);
        expect((await player.look(8)).entities.filter(({ type, id }) => type === 'object' && id === CANNON)).toEqual([]);
        expect(await said()).toEqual(expect.arrayContaining(['You pick up the cannon,', "It's really heavy."]));
    }, 400_000);

    it('goes on standing without its owner, is theirs again, decays, and is given anew by Nulodion', async () => {
        await begin(BEACH, [...PARTS, { itemId: BALL, amount: 10 }]);
        await setUp();
        await add(BALL, CANNON, () => ballsIn(self()) === 10);
        await scene.relog(time);
        expect([partsOut(self()), ballsIn(self()), cannonOf(self())?.parts]).toEqual([4, 10, 4]);

        // Its time, but for its last ticks, gone by
        cannonOf(self())!.goneAt = scene.world.currentTick + 5;
        await until(() => cannonOf(self()) === undefined);
        await time.advance(1);
        expect(await said()).toContain('Your cannon has decayed.');
        expect(partsOut(self())).toBe(4);
        // Another may not be set up in the meantime
        self().inventory.add({ itemId: BASE, amount: 1 });
        await time.advance(1);
        await clickItem(BASE, 'Set-up');
        await time.advance(3);
        expect(await said()).toContain('You cannot construct more than one Cannon at a time.');
        self().inventory.clear();

        self().teleport(self().position.copy().setX(BY_NULODION.x).setY(BY_NULODION.y));
        await time.advance(4);
        const nulodion = (await player.look(6)).entities.find(({ type, name }) => type === 'npc' && name === 'Nulodion')!;
        await player.click(nulodion.ref, 'Talk-to');
        const heard = await talkThrough(player, time, ["I've lost my cannon."], 60);
        expect(heard).toContain('The dwarf gives you a new cannon.');
        expect(PARTS.map(held)).toEqual([1, 1, 1, 1]);
        expect([partsOut(self()), ballsIn(self())]).toEqual([0, 10]);
        expect(STANDS_TICKS).toBe(2500);
    }, 400_000);

    /** The balls a cannon at work spends in so many rounds on a goblin who does not die. */
    const spentOn = async (goblin: Npc, rounds: number): Promise<number> => {
        const before = ballsIn(self());
        for (let tick = 0; tick < rounds * 8; tick++) {
            goblin.skills.setLevel('hitpoints', 5000);
            await time.advance(1);
        }
        return before - ballsIn(self());
    };
    /** The same, of one who stands so many tiles from its middle and does not stir. */
    const shotsAt = async (dx: number, dy: number, rounds: number): Promise<number> => {
        const goblin = await beside(dx, dy, 'rs:goblin');
        goblin.freeze(1000);
        const spent = await spentOn(goblin, rounds);
        goblin.despawn();
        await time.advance(1);
        return spent;
    };

    it('shoots once a round at what stands in a square, twice where two meet, never between them, and at nobody without its owner', async () => {
        await begin(BEACH, [...PARTS, { itemId: BALL, amount: 30 }]);
        await setUp();
        await add(BALL, CANNON, () => ballsIn(self()) === 30);
        await clickCannon('Fire');
        await time.advance(1);
        expect([await shotsAt(0, 4, 3), await shotsAt(1, 3, 3), await shotsAt(2, 4, 3)]).toEqual([3, 6, 0]);

        // Dead, they lose it and may claim it (Jagex's manual)
        const goblin = await beside(0, 4, 'rs:goblin');
        goblin.freeze(1000);
        goblin.skills.setLevel('hitpoints', 5000);
        void die(self(), null);
        await time.advance(1);
        const left = ballsIn(self());
        await time.advance(12);
        expect([cannonOf(self()), partsOut(self()), ballsIn(self())]).toEqual([undefined, 4, left]);
        expect((await player.look(8)).entities.filter(({ type, id }) => type === 'object' && id === CANNON)).toEqual([]);
    }, 400_000);

    it('holds its fire, and says why, at a monster somebody else is fighting where only two may', async () => {
        await begin({ x: 3222, y: 3218 }, [...PARTS, { itemId: BALL, amount: 30 }]);
        const field = lonelyField(scene.world);
        self().teleport(field);
        await time.advance(3);
        // The cannon reaches nineteen tiles, and a rat may stroll into that from farther off
        scene.world.npcList
            .filter(npc => npc?.exists && Math.max(Math.abs(npc.position.x - field.x), Math.abs(npc.position.y - field.y)) < 50)
            .forEach(npc => scene.world.deregisterNpc(npc!));
        await setUp();
        await add(BALL, CANNON, () => ballsIn(self()) === 30);
        const goblin = await scene.world.spawnNpc('rs:goblin', new Position(field.x, field.y + 4), 'SOUTH', 0, null, { respawn: false });
        goblin.freeze(1000);
        const { player: other, leave } = await placeBystander(scene.world, 'other', new Position(field.x + 1, field.y + 4));
        await clickCannon('Fire');
        for (let tick = 0; tick < 24; tick++) {
            goblin.skills.setLevel('hitpoints', 5000);
            dealDamage(goblin, { damage: 1, source: other });
            await time.advance(1);
        }
        expect([ballsIn(self()), await said()]).toEqual([30, expect.arrayContaining(['Someone else is fighting that.'])]);
        leave();
        await time.advance(12);
        expect(await spentOn(goblin, 2)).toBeGreaterThan(0);
    }, 400_000);

    it('is broken, sooner or later, by the King Black Dragon it shoots at, and its owner may claim it', async () => {
        await begin(BEACH, [...PARTS, { itemId: BALL, amount: 30 }]);
        await setUp();
        await add(BALL, CANNON, () => ballsIn(self()) === 30);
        const dragon = await beside(0, 5, 'rs:king_black_dragon');
        dragon.freeze(1000);
        await clickCannon('Fire');
        for (let tick = 0; tick < 240 && cannonOf(self()); tick++) {
            dragon.skills.setLevel('hitpoints', 5000);
            self().skills.setLevel('hitpoints', 99);
            await time.advance(1);
        }
        await time.advance(1);
        expect(await said()).toContain('Your cannon has been destroyed!');
        expect([cannonOf(self()), partsOut(self())]).toEqual([undefined, 4]);
    }, 400_000);

    it('is not set up by who is killed as they step back from its place', async () => {
        await begin(BEACH, PARTS);
        await clickItem(BASE, 'Set-up');
        const stood = String(at());
        await until(() => String(at()) !== stood, 4);
        dealDamage(self(), { damage: 200, atOnce: true });
        await time.advance(3);
        expect([partsOut(self()), cannonOf(self())]).toEqual([0, undefined]);
    }, 240_000);

    it('may not be set up in the Slayer Tower, nor against a wall', async () => {
        await begin({ x: 3429, y: 3545 }, [BASE]);
        await clickItem(BASE, 'Set-up');
        await time.advance(3);
        expect(await said()).toContain("A strange magical force won't let you set up a cannon here.");
        // In a corner inside the castle of Lumbridge
        self().teleport(self().position.copy().setX(3206).setY(3219));
        await time.advance(3);
        await clickItem(BASE, 'Set-up');
        await time.advance(3);
        expect(await said()).toContain("There isn't enough space to set up here.");
        expect([partsOut(self()), held(BASE)]).toEqual([0, 1]);
    }, 240_000);
});
