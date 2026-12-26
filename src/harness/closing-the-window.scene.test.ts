import { readFileSync } from 'fs';
import { join } from 'path';
import { findItem } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import { FULL_RUN_ENERGY, type Player } from '@engine/world/actor/player/player';
import { openArena } from '@engine/world/arena';
import { Position } from '@engine/world/position';
import { combatStateOf, stillInTheFight } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { turnOn } from '@plugins/combat/core/turn-on';
import { activatePrayer, prayerByKey } from '@plugins/combat/prayer/prayers';
import { onObstacle, walkOver } from '@plugins/skills/agility/obstacles';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Closing the client in a fight is no way out: the player stays in the world for as long as the logout button would refuse them, a
 * minute at most, and whoever is dying until they have died (Lost City 377's engine, World.ts, processLogouts). Logging in anew
 * meanwhile, they get themselves back as they stood, and the fight with them. The second player's client is killed for it.
 */
describe('a player who closes their client', () => {
    const AT = { x: 3222, y: 3218 };
    const BESIDE = { x: 3224, y: 3218 };
    const LUMBRIDGE = { x: 3222, y: 3218 };
    const THINGS = ['rs:rune_platebody', 'rs:rune_platelegs', 'rs:rune_full_helm', 'rs:rune_kiteshield', 'rs:bucket', 'rs:pot'];
    const HITPOINTS = 20;
    const FIGHT_TICKS = 16;
    const MOST_TICKS = 100;
    const id = (key: string): number => findItem(key)!.gameId;

    let scene: Scene;
    let time: Lockstep;
    let first: PlayerChannel;
    let second: PlayerChannel;
    const online = () => scene.world.findPlayer(scene.secondUsername);
    const copies = () => scene.world.playerList.filter(player => player?.username === scene.secondUsername).length;
    const things = (player: Player) => player.inventory.items.filter(Boolean).map(item => item!.itemId);
    const saved = () => {
        const { saveDir } = (scene as unknown as { harness: { saveDir: string } }).harness;
        return JSON.parse(readFileSync(join(saveDir, `${scene.secondUsername}.json`), 'utf8'));
    };
    const savedThings = (): number[] =>
        saved()
            .inventory.filter(Boolean)
            .map(({ itemId }: { itemId: number }) => itemId);
    const lying = (at: Position) => {
        const ids = scene.world.globalInstance.getTileModifications(at).mods.worldItems.map(({ itemId }) => itemId);
        return THINGS.filter(key => ids.includes(id(key))).map(key => ids.filter(each => each === id(key)).length);
    };

    const begin = async (seed: number): Promise<Player> => {
        scene = await Scene.create({ seed });
        scene.placePlayer({ at: AT });
        scene.placeSecondPlayer({
            at: BESIDE,
            skills: { hitpoints: HITPOINTS, prayer: 43 },
            inventory: THINGS.map(key => ({ itemId: id(key), amount: 1 })),
            settings: { autoRetaliateEnabled: false },
        });
        scene.removeNpcsInView(AT);
        const begun = await scene.begin();
        ({ time, player: first } = begun);
        second = begun.second!;
        return online()!;
    };
    /** Their window is shut; the server hears of it in its own time. */
    const close = async (player: Player): Promise<void> => {
        scene.loseSecondClient(time, 'killed');
        for (let wait = 0; wait < 500 && !player.linkDead && online() === player; wait++) {
            await new Promise(resolve => setTimeout(resolve, 10));
        }
    };
    const strike = async (player: Player, damage = 1): Promise<Npc> => {
        const goblin = await scene.world.spawnNpc('rs:goblin', new Position(BESIDE.x + 1, BESIDE.y), 'WEST', 0);
        dealDamage(player, { damage, source: goblin });
        await time.advance(1);
        return goblin;
    };

    afterEach(async () => {
        await scene?.destroy();
    });

    it('is gone at once when they only stood about', async () => {
        const player = await begin(601);
        await close(player);
        expect(online()).toBeNull();
        expect(savedThings()).toHaveLength(THINGS.length);
    }, 120_000);

    it('stays while the fight lasts and ten seconds after its last blow, though whoever dealt it is gone', async () => {
        const player = await begin(602);
        (await strike(player)).despawn();
        await close(player);
        expect(player.linkDead).toBe(true);
        await time.advance(FIGHT_TICKS - 4);
        expect(online()).toBe(player);
        await time.advance(6);
        expect(online()).toBeNull();
    }, 120_000);

    it('is let go after a minute of a fight that does not end', async () => {
        const player = await begin(603);
        const goblin = await strike(player);
        await close(player);
        for (let tick = 0; tick < MOST_TICKS - 5; tick++) {
            player.skills.setLevel('hitpoints', HITPOINTS);
            dealDamage(player, { damage: 1, source: goblin });
            await time.advance(1);
        }
        expect(online()).toBe(player);
        for (let tick = 0; tick < 10; tick++) {
            dealDamage(player, { damage: 1, source: goblin });
            await time.advance(1);
        }
        expect(online()).toBeNull();
    }, 180_000);

    it.each([
        ['three', false, 3],
        ['four with Protect Item', true, 4],
    ])(
        'dies all the same: %s things kept, the rest on the ground, and each once',
        async (_name, praying, kept) => {
            const player = await begin(604);
            if (praying) {
                activatePrayer(player, prayerByKey('protect_item')!);
            }
            const from = player.position.copy();
            player.setRunEnergy(1000);
            dealDamage(player, { damage: HITPOINTS });
            await time.advance(1);
            expect(combatStateOf(player).dying).toBe(true);
            await close(player);
            expect(online()).toBe(player);
            await time.advance(8);
            expect(online()).toBeNull();
            expect(savedThings()).toHaveLength(kept);
            expect(saved().position).toMatchObject(LUMBRIDGE);
            expect(player.runEnergy).toBe(FULL_RUN_ENERGY);
            expect(lying(from)).toEqual(Array(THINGS.length - kept).fill(1));
        },
        120_000,
    );

    it('gets themselves back with a new login, and the fight with them', async () => {
        const player = await begin(605);
        const goblin = await strike(player, 5);
        turnOn(goblin, player);
        await time.advance(1);
        await close(player);
        const { x, y } = player.position;
        const left = player.skills.hitpoints.level;
        await scene.openSecondClient(time);
        const back = online()!;
        expect(back).not.toBe(player);
        expect(copies()).toBe(1);
        expect([back.position.x, back.position.y]).toEqual([x, y]);
        expect(back.skills.hitpoints.level).toBeLessThanOrEqual(left);
        expect(things(back)).toHaveLength(THINGS.length);
        expect(combatStateOf(goblin).target).toBe(back);
        expect(stillInTheFight(back)).toBe(true);
    }, 180_000);

    it('comes back dead with a new login in the middle of dying', async () => {
        const player = await begin(606);
        const from = player.position.copy();
        dealDamage(player, { damage: HITPOINTS });
        await time.advance(1);
        await close(player);
        // The death stands still until the login is here: the world only goes on as it is stepped
        expect(combatStateOf(player).dying).toBe(true);
        await scene.openSecondClient(time);
        const back = online()!;
        expect(copies()).toBe(1);
        expect(things(back)).toHaveLength(3);
        expect(back.skills.hitpoints.level).toBe(HITPOINTS);
        expect(lying(from)).toEqual([1, 1, 1]);
    }, 180_000);

    it('is saved with all they have when the server stops meanwhile, and dies at the next login if they were dying', async () => {
        const player = await begin(607);
        dealDamage(player, { damage: HITPOINTS });
        await time.advance(1);
        await close(player);
        // What a stop and a deploy do to everybody
        scene.world.kickAllPlayers();
        expect(online()).toBeNull();
        expect(savedThings()).toHaveLength(THINGS.length);
        await scene.openSecondClient(time);
        await time.advance(8);
        const back = online()!;
        expect(back.skills.hitpoints.level).toBe(HITPOINTS);
        expect(things(back)).toHaveLength(3);
    }, 180_000);

    it('leaves a trade at once, for the other to go on, and keeps what they had offered', async () => {
        const player = await begin(608);
        (await strike(player)).despawn();
        const named = (name: string) => (entity: { type: string; name: string | null }) =>
            entity.type === 'player' && entity.name?.toLowerCase() === name;
        await second.click((await second.look(4)).entities.find(named(scene.username))!.ref, 'Trade with');
        await time.advanceAll(3);
        await first.click((await first.look(4)).entities.find(named(scene.secondUsername))!.ref, 'Trade with');
        await time.advanceAll(4);
        const other = scene.world.findPlayer(scene.username)!;
        expect(other.interfaceState.getWidget('screen')).toBeTruthy();
        await close(player);
        expect(player.linkDead).toBe(true);
        expect(other.interfaceState.getWidget('screen')).toBeFalsy();
        expect(things(player)).toHaveLength(THINGS.length);
    }, 180_000);

    describe('on an obstacle', () => {
        const TILES = 14;
        /** Off along a log of our own making, over the castle's yard: what every obstacle does (skills/agility/obstacles.ts). */
        const setsOff = (player: Player): Position => {
            void onObstacle(player, () => walkOver(player, 0, TILES));
            return new Position(BESIDE.x, BESIDE.y + TILES, 0);
        };

        it('gets to its end first, and is saved there', async () => {
            const player = await begin(611);
            const end = setsOff(player);
            await time.advance(3);
            await close(player);
            expect(online()).toBe(player);
            await time.advance(TILES + 3);
            expect(online()).toBeNull();
            expect(saved().position).toMatchObject({ x: end.x, y: end.y });
        }, 120_000);

        it('falls after it when they were dying, though nobody is there: dead once, and saved where the dead come back', async () => {
            const player = await begin(612);
            const end = setsOff(player);
            await time.advance(3);
            dealDamage(player, { damage: HITPOINTS, atOnce: true });
            await time.advance(1);
            expect(combatStateOf(player).dying).toBe(true);
            await close(player);
            await time.advance(TILES - 4);
            expect(online()).toBe(player);
            expect(player.position.x).toBe(end.x);
            await time.advance(14);
            expect(online()).toBeNull();
            expect(saved().position).toMatchObject(LUMBRIDGE);
            expect(savedThings()).toHaveLength(3);
            // Where they fell, not where they were struck, and each thing once
            expect(lying(end)).toEqual(Array(THINGS.length - 3).fill(1));
        }, 120_000);
    });

    it('cannot come into an encounter halfway with a new login: only a client that reconnects takes it up again', async () => {
        const player = await begin(610);
        const hold = player.lock.hold('encounter');
        await close(player);
        expect(await player.makeWay()).toBeNull();
        expect(online()).toBe(player);
        hold.release();
        await time.advance(2);
        expect(online()).toBeNull();
    }, 120_000);

    it('is let out of a private place as by any logout', async () => {
        const player = await begin(609);
        openArena(player, { around: new Position(3210, 3210) });
        await time.advance(2);
        dealDamage(player, { damage: 1, source: scene.world.findPlayer(scene.username) });
        await time.advance(1);
        await close(player);
        await time.advance(FIGHT_TICKS + 2);
        expect(online()).toBeNull();
        expect(saved().position).toMatchObject(BESIDE);
    }, 180_000);
});
