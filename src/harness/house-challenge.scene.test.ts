import { gameId } from '@engine/config/item-keys';
import { SeededRandomSource } from '@engine/util/rng';
import { Player } from '@engine/world/actor/player/player';
import { isDying, maxHitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { homeOf } from '@plugins/skills/construction/home';
import { GROUND_PLANE, type OwnedHouse } from '@plugins/skills/construction/owned-house';
import { visit } from '@plugins/skills/construction/visits';
import type { EntityView, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { AtHome } from './util/at-home';

/** Challenge mode in a house's dungeon for its owner and a guest, each with a client: the lever and its traps, the cage, the guards, the doors and the prize. */
describe("a house's challenge mode", () => {
    const GUEST = 'harness2';
    const ABLE = { attack: 99, strength: 99, defence: 99, agility: 99, thieving: 99, hitpoints: 99 };
    const THRONE = { x: 0, y: 1 };
    const Below = { cage: { x: 0, y: 1, level: -1 }, corridor: { x: 0, y: 2, level: -1 }, treasure: { x: 0, y: 3, level: -1 } };
    const COINS = 'rs:coins';
    const Id = {
        lever: 13674,
        cageDoor: 13314,
        fire: 13337,
        steelBars: 13681,
        trap: 13362,
        door: 13344,
        openDoor: 13350,
        crate: 13283,
        demon: { thing: 13378, npc: 3593 },
        skeleton: { thing: 13366, npc: 3581 },
    };
    const Anim = { pulls: 3611, falls: 1950, lands: 3640, leaps: 3627, caught: 3630, entwined: { start: 3634, held: 3636, ends: 3635 } };

    let scene: Scene;
    let player: PlayerChannel;
    let friend: PlayerChannel;
    let time: Lockstep;
    let host: AtHome;
    let guest: AtHome;

    const house = (): OwnedHouse => host.self.savedMetadata.house;
    const npc = async (channel: PlayerChannel, id: number): Promise<EntityView | undefined> =>
        (await channel.look(15)).entities.find(({ type, id: one }) => type === 'npc' && one === id);
    const says = (who: AtHome, line: string, ticks = 8): Promise<void> => who.until(async () => (await who.chat()).includes(line), ticks);
    const heal = (): void => [host.self, guest.self].forEach(who => setHitpoints(who, maxHitpointsOf(who)));

    const settle = async (floor: string): Promise<void> => {
        await host.settle([
            { kind: 'throne_room', ...THRONE, turn: 0, pieces: { lever: 'oak_lever', trapdoor: 'oak_trapdoor', floor } },
            {
                kind: 'oubliette',
                ...Below.cage,
                turn: 0,
                pieces: { prison: 'oak_cage', floor: 'flame_pit', ladder: 'oak_ladder', guard: 'skeleton_guard' },
            },
            { kind: 'corridor', ...Below.corridor, turn: 0, pieces: { trap_1: 'man_trap', door_1: 'oak_door' } },
            { kind: 'treasure_room', ...Below.treasure, turn: 0, pieces: { monster: 'demon', treasure: 'wooden_crate' } },
        ]);
        void visit(guest.self, homeOf(host.self)!, () => true);
        await time.advance(4);
        heal();
        await host.standIn(THRONE, { x: 5, y: 6 });
    };
    const challenge = async (option = 'Challenge mode'): Promise<void> => {
        await host.use(Id.lever, 'Challenge-mode');
        await host.choose(option);
        await time.advance(1);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2575 });
        scene.placePlayer({ at: { x: 2953, y: 3224 }, skills: ABLE });
        scene.placeSecondPlayer({ at: { x: 2954, y: 3224 }, skills: ABLE });
        const begun = await scene.begin();
        ({ player, time } = begun);
        friend = begun.second!;
        host = new AtHome(scene, player, time);
        guest = new AtHome(scene, friend, time, GUEST);
        [host, guest].forEach(who => (who.self.settings.autoRetaliateEnabled = false));
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has its owner fill the chest while the mode is off', async () => {
        await settle('trapdoor');
        host.self.giveItem({ itemId: gameId(COINS), amount: 1000 });
        await host.standIn(Below.treasure, { x: 2, y: 5 });
        await host.use(Id.crate, 'Open');
        await host.choose('Click here to continue');
        await host.choose('Add coins');
        await time.advance(2);
        await player.say('1000');
        await host.until(() => house().treasure === 1000);
        expect(host.held(COINS)).toBe(0);
        expect(await host.see(Id.demon.thing)).toHaveLength(1);
        expect(await npc(player, Id.demon.npc)).toBeUndefined();
    });

    it('is turned on by the lever, for everybody to hear, and its monsters are alive', async () => {
        await host.standIn(THRONE, { x: 5, y: 6 });
        await challenge();
        for (const who of [host, guest]) {
            await says(who, 'Challenge mode is on.');
            expect(await who.chat()).toContain('Treasure: Coins x 1,000');
        }
        await host.standIn(Below.treasure, { x: 2, y: 5 });
        expect(await npc(player, Id.demon.npc)).toBeDefined();
        expect(await host.see(Id.demon.thing)).toHaveLength(0);
        await host.use(Id.crate, 'Open');
        await says(host, 'Only guests can open the chest when the house is in challenge mode.');
    });

    it('drops a guest through the floor into the fire, and they pick the lock of the cage', async () => {
        await host.standIn(THRONE, { x: 5, y: 6 });
        await guest.standIn(THRONE, { x: 3, y: 3 });
        heal();
        const falls = jest.spyOn(guest.self, 'playAnimation');
        await host.use(Id.lever, 'Pull');
        await says(guest, 'You fall through the trapdoor!');
        await guest.until(() => guest.self.position.level === GROUND_PLANE - 1, 8);
        await time.advance(4);
        expect(falls.mock.calls.map(([animation]) => animation)).toEqual(expect.arrayContaining([Anim.falls, Anim.lands]));
        falls.mockRestore();
        // Every tick one to three
        const before = guest.self.skills.getLevel('hitpoints');
        await time.advance(5);
        const burnt = before - guest.self.skills.getLevel('hitpoints');
        expect(burnt).toBeGreaterThanOrEqual(4);
        expect(burnt).toBeLessThanOrEqual(18);
        const { y } = guest.self.position;
        let heard: { id: number; delay: number }[] = [];
        await guest.use(Id.cageDoor, 'Open');
        await says(guest, 'The door is locked.');
        for (
            let tries = 0;
            tries < 5 && guest.self.position.y <= y + 2 && !(await guest.chat()).includes('You pick the lock and the door opens.');
            tries++
        ) {
            setHitpoints(guest.self, maxHitpointsOf(guest.self));
            heard = await guest.hears(async () => {
                await guest.use(Id.cageDoor, 'Pick-lock');
                await time.advance(6);
            });
        }
        await says(guest, 'You pick the lock and the door opens.');
        // unlock twice, and gate_open
        expect(heard.map(({ id }) => id).filter(id => [67, 2419].includes(id))).toEqual([2419, 2419, 67]);
        await time.advance(3);
        // Out of the cage nothing burns, and the door is shut behind them
        heal();
        await time.advance(3);
        expect(await guest.see(Id.cageDoor)).toHaveLength(1);
    }, 600_000);

    it('has a trap nobody sees, which is leapt aside from or takes nine hitpoints and more', async () => {
        await guest.standIn(Below.corridor, { x: 3, y: 4 });
        expect(await guest.see(13357)).toHaveLength(0);
        const played = jest.spyOn(guest.self, 'playAnimation');
        const did = (animation: number): boolean => played.mock.calls.some(([one]) => one === animation);
        // The clumsier the sooner caught, and the nimbler the sooner past
        for (const [agility, wanted] of [
            [1, Anim.caught],
            [99, Anim.leaps],
        ]) {
            guest.self.skills.setLevel('agility', agility);
            played.mockClear();
            for (let tries = 0; tries < 20 && !did(wanted); tries++) {
                heal();
                await guest.standIn(Below.corridor, { x: 3, y: 5 });
                await time.advance(6);
            }
            expect(did(wanted)).toBe(true);
        }
        played.mockRestore();
    }, 600_000);

    it('has a vine that holds whom it catches for eight ticks, and tries them again four later', async () => {
        const { pieces } = house().rooms.find(({ kind }) => kind === 'corridor')!;
        const { self } = guest;
        // Whoever fails every roll
        const dice = jest.spyOn(SeededRandomSource.prototype, 'next').mockReturnValue(0.9999);
        self.skills.setLevel('agility', 1);
        const { start, held, ends } = Anim.entwined;
        // By the world's own clock, from the tick it springs in: that may be while they are still being put there
        let sprang: number | undefined;
        const since = (): number => scene.world.currentTick - sprang!;
        const did: string[] = [];
        const played = jest.spyOn(self, 'playAnimation').mockImplementation(animation => {
            if (animation === start) {
                sprang ??= scene.world.currentTick;
            }
            if (sprang !== undefined) {
                did.push(`${animation}@${since()}`);
            }
        });
        const stopped = jest
            .spyOn(self, 'stopAnimation')
            .mockImplementation(() => void (sprang !== undefined && did.push(`ended@${since()}`)));
        // At the end of which tick they may go: their first step is in the next
        let free: number | undefined;
        const ticked = jest.spyOn(self, 'reset').mockImplementation(async function (this: Player) {
            if (sprang !== undefined && !self.delayManager.isDelayed()) {
                free ??= since();
            }
            return Player.prototype.reset.call(self);
        });
        try {
            pieces.trap_1 = 'tangle_vine';
            await guest.standIn(Below.corridor, { x: 3, y: 5 });
            await guest.until(() => sprang !== undefined && since() >= 12, 30);
            expect(did).toEqual([`${start}@0`, ...[1, 2, 3, 4].map(at => `${held}@${at}`), `${ends}@5`, 'ended@8', `${start}@12`]);
            expect(free).toBe(8);
        } finally {
            [dice, played, stopped, ticked].forEach(spy => spy.mockRestore());
            pieces.trap_1 = 'man_trap';
            self.skills.setLevel('agility', 99);
        }
        // Off it, and out of what it began last
        await guest.standIn(Below.corridor, { x: 3, y: 6 });
        await time.advance(10);
    }, 600_000);

    it('has a hole that swallows whom it catches: not to be seen from the third tick till they lie in the oubliette in the fifth', async () => {
        const { pieces } = house().rooms.find(({ kind }) => kind === 'corridor')!;
        const { self } = guest;
        const dice = jest.spyOn(SeededRandomSource.prototype, 'next').mockReturnValue(0.9999);
        self.skills.setLevel('agility', 1);
        let sprang: number | undefined;
        const did: string[] = [];
        const does = (what: string): void => {
            if (sprang !== undefined) {
                did.push(`${what}@${scene.world.currentTick - sprang}`);
            }
        };
        const played = jest.spyOn(self, 'playAnimation').mockImplementation(animation => {
            if (animation === Anim.falls) {
                sprang ??= scene.world.currentTick;
            }
            does(String(animation));
        });
        const stopped = jest.spyOn(self, 'stopAnimation').mockImplementation(() => does('ended'));
        const looks = jest.spyOn(self, 'transformInto');
        looks.mockImplementation(look => {
            does(look ? 'gone' : 'seen');
            Player.prototype.transformInto.call(self, look);
        });
        try {
            pieces.trap_1 = 'teleport_trap';
            await guest.standIn(Below.corridor, { x: 3, y: 5 });
            await guest.until(() => did.includes(`${Anim.lands}@5`), 30);
            expect(did.slice(0, 5)).toEqual([`${Anim.falls}@0`, 'ended@3', 'gone@3', 'seen@5', `${Anim.lands}@5`]);
            expect(homeOf(self)!.roomOf(self.position)?.kind).toBe('oubliette');
        } finally {
            [dice, played, stopped, looks].forEach(spy => spy.mockRestore());
            pieces.trap_1 = 'man_trap';
            self.skills.setLevel('agility', 99);
        }
        expect(self.savedMetadata.npcTransformation).toBeUndefined();
        await guest.standIn(Below.corridor, { x: 3, y: 6 });
        heal();
        await time.advance(3);
    }, 600_000);

    it('has a door that is locked to a guest till they force it, and open to its owner', async () => {
        await guest.standIn(Below.corridor, { x: 3, y: 6 });
        await host.standIn(Below.corridor, { x: 4, y: 6 });
        heal();
        await guest.use(Id.door, 'Open');
        await says(guest, 'The door is locked.');
        for (let tries = 0; tries < 8 && !(await guest.see(Id.openDoor)).length; tries++) {
            heal();
            await guest.use(Id.door, 'Force');
            await time.advance(4);
        }
        expect(await guest.see(Id.openDoor)).toHaveLength(1);
        await guest.use(Id.openDoor, 'Close');
        await guest.until(async () => (await guest.see(Id.door)).length === 1);
        let heard: { id: number; delay: number }[] = [];
        for (let tries = 0; tries < 8 && !(await guest.see(Id.openDoor)).length; tries++) {
            heal();
            heard = await guest.hears(async () => {
                await guest.use(Id.door, 'Pick-lock');
                await time.advance(4);
            });
        }
        // pick_lock a little after unlock and nicedoor_open, in the order they are sent
        expect(heard.filter(({ id }) => [81, 2407, 2419].includes(id))).toEqual([
            { id: 2407, delay: 5 },
            { id: 2419, delay: 0 },
            { id: 81, delay: 0 },
        ]);
        await guest.use(Id.openDoor, 'Close');
        await guest.until(async () => (await guest.see(Id.door)).length === 1);
        await host.use(Id.door, 'Open');
        await host.until(async () => (await host.see(Id.openDoor)).length === 1);
    }, 600_000);

    it('gives the prize to the first who opens the chest once its guardian is dead, and that is back in its time', async () => {
        await guest.standIn(Below.treasure, { x: 2, y: 5 });
        heal();
        await guest.use(Id.crate, 'Open');
        await time.advance(2);
        expect(guest.held(COINS)).toBe(0);
        const demon = scene.world.npcList.find(one => one?.instance === guest.self.instance && one.id === Id.demon.npc)!;
        setHitpoints(demon, 1);
        const { attack, strength: might } = guest.self.skills;
        const before = [attack.exp, might.exp];
        await friend.click((await npc(friend, Id.demon.npc))!.ref, 'Attack');
        await guest.until(() => isDying(demon), 60);
        await guest.until(async () => (await npc(friend, Id.demon.npc)) === undefined, 12);
        const gone = scene.world.currentTick;
        expect([attack.exp, might.exp]).toEqual(before);
        await guest.use(Id.crate, 'Open');
        await guest.until(() => guest.held(COINS) === 1000);
        await says(guest, 'In the chest you find 1,000 coins!');
        await host.until(async () => (await host.chat()).some(line => line.endsWith('has reached the treasure: Coins x 1,000')), 4);
        expect(house().treasure).toBeUndefined();
        await guest.until(async () => (await npc(friend, Id.demon.npc)) !== undefined, 110);
        expect(scene.world.currentTick - gone).toBeGreaterThanOrEqual(98);
        expect(scene.world.currentTick - gone).toBeLessThanOrEqual(103);
    }, 600_000);

    it('ends by the lever, and as PvP mode has them fight each other below ground alone', async () => {
        await host.standIn(THRONE, { x: 5, y: 6 });
        await host.use(Id.lever, 'Challenge-mode');
        await says(guest, 'Challenge mode has ended.');
        await challenge('PvP challenge mode');
        await says(guest, 'PvP Challenge mode is on.');
        const optionsOn = async (channel: PlayerChannel, name: string): Promise<string[]> => {
            const { entities } = await channel.look(15);
            const other = entities.find(({ type, name: called }) => type === 'player' && called?.toLowerCase().includes(name))!;
            return (await channel.menuFor(other.ref)).options;
        };
        await guest.standIn(THRONE, { x: 5, y: 4 });
        expect(await optionsOn(player, GUEST)).not.toContain('Attack');
        await guest.standIn(Below.corridor, { x: 3, y: 1 });
        await host.standIn(Below.corridor, { x: 4, y: 1 });
        heal();
        expect(await optionsOn(player, GUEST)).toContain('Attack');
        setHitpoints(guest.self, 1);
        guest.self.giveItem('rs:lobster');
        const { entities } = await player.look(15);
        await player.click(entities.find(({ type, name }) => type === 'player' && name?.toLowerCase().includes(GUEST))!.ref, 'Attack');
        await guest.until(() => isDying(guest.self), 80);
        await guest.until(() => !isDying(guest.self) && homeOf(guest.self) === undefined, 20);
        expect(guest.held('rs:lobster')).toBe(1);
        expect(guest.self.position.x).toBeLessThan(6000);
    }, 600_000);

    it('has a cage of steel to hold a guest in, and one of magic to be rid of them', async () => {
        await settle('steel_cage');
        await guest.standIn(THRONE, { x: 3, y: 3 });
        await host.use(Id.lever, 'Pull');
        await time.advance(2);
        expect(await guest.see(Id.steelBars)).toHaveLength(4);
        const { x, y } = guest.self.position;
        await friend.walkTo(x, y - 2);
        await time.advance(4);
        expect(guest.self.position.y).toBeGreaterThanOrEqual(y);
        await host.choose('Release');
        await time.advance(2);
        expect(await guest.see(Id.steelBars)).toHaveLength(0);
        await friend.walkTo(x, y - 2);
        await guest.until(() => guest.self.position.y === y - 2);

        await settle('greater_magic_cage');
        await guest.standIn(THRONE, { x: 3, y: 3 });
        await host.use(Id.lever, 'Pull');
        await host.choose('Expel from house');
        await guest.until(() => homeOf(guest.self) === undefined, 6);
        expect(homeOf(host.self)).toBeDefined();
    }, 600_000);
});
