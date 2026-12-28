import { equipmentIndex } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { hitpointsOf, isDying, maxHitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { homeOf } from '@plugins/skills/construction/home';
import { GROUND_PLANE } from '@plugins/skills/construction/owned-house';
import { expelGuests, visit } from '@plugins/skills/construction/visits';
import type { EntityView, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { AtHome, GARDEN } from './util/at-home';
import { clickInView } from './util/click-in-view';

/** Two players in a house's combat room, each with a client: into each kind of ring and out of it, what it refuses, and a fight to the end. */
describe("a house's combat room", () => {
    const ROOM = { x: 0, y: 1 };
    const [HOST, GUEST] = ['harness', 'harness2'];
    const GLOVES = 'rs:boxing_gloves';
    const PUGEL = 'rs:pugel';
    const HAND = equipmentIndex('main_hand');
    const HEAD = equipmentIndex('head');
    const Id = { rack: 13383, boxingRopes: [13129, 13130, 13131, 13132], barrier: 13145, beam: 13142, ends: [13143, 13144] };
    const HEADINGS = 12;
    const Anim = { jab: 3678, bash: 3595 };

    let scene: Scene;
    let player: PlayerChannel;
    let friend: PlayerChannel;
    let time: Lockstep;
    let host: AtHome;
    let guest: AtHome;

    /** Where somebody stands in the room, from its south-west corner. */
    const spot = ({ position }: Player): [number, number] => [position.x - GARDEN.x - ROOM.x * 8, position.y - GARDEN.y - ROOM.y * 8];
    const isInRing = (who: Player): boolean => spot(who).every(at => at >= 2 && at <= 5);
    const put = (who: Player, at: { x: number; y: number }): void =>
        void who.teleport(new Position(GARDEN.x + ROOM.x * 8 + at.x, GARDEN.y + ROOM.y * 8 + at.y, GROUND_PLANE), true, true);
    const wear = (who: Player, slot: number, key: string | null): void => {
        who.equipment.set(slot, key === null ? null : { itemId: gameId(key), amount: 1 });
        who.equipmentChanged();
    };
    /** A house with this ring in it, and both of them in the room, with nothing on and nothing carried. */
    const settle = async (ring: string): Promise<void> => {
        await host.settle([{ kind: 'combat_room', ...ROOM, turn: 0, pieces: { ring, storage: 'extra_weapons_rack' } }]);
        void visit(guest.self, homeOf(host.self)!, () => true);
        await time.advance(4);
        for (const who of [host.self, guest.self]) {
            who.inventory.clear();
            [HAND, HEAD].forEach(slot => wear(who, slot, null));
            setHitpoints(who, maxHitpointsOf(who));
        }
        put(host.self, { x: 2, y: 1 });
        put(guest.self, { x: 4, y: 1 });
        await time.advance(3);
    };
    const seenBy = async (channel: PlayerChannel, name: string): Promise<EntityView> => {
        const { entities } = await channel.look(15);
        return entities.find(({ type, name: called }) => type === 'player' && called?.toLowerCase().includes(name))!;
    };
    const attack = async (channel: PlayerChannel, name: string): Promise<void> => {
        await channel.click((await seenBy(channel, name)).ref, 'Attack');
    };
    /** What somebody is offered on another, turning the camera until they have them in the picture. */
    const offeredOn = async (channel: PlayerChannel, name: string): Promise<string[]> => {
        const { ref } = await seenBy(channel, name);
        await channel.camera('up', 80);
        for (let heading = 0; heading < HEADINGS; heading++) {
            const offered = await channel.menuFor(ref).catch(() => null);
            if (offered?.options.length) {
                return offered.options;
            }
            await channel.camera('left', 20);
            await time.advance(1);
        }
        throw new Error(`${name} is in the picture from no side`);
    };
    /** Fights till the other has fallen and is back; what both were seen to do. */
    const beat = async (winner: PlayerChannel, loser: AtHome, name: string): Promise<{ winner: number[]; loser: number[] }> => {
        const seen = { winner: [] as number[], loser: [] as number[] };
        const struck = loser === guest ? host.self : guest.self;
        const spies = [jest.spyOn(struck, 'playAnimation').mockName('winner'), jest.spyOn(loser.self, 'playAnimation').mockName('loser')];
        setHitpoints(loser.self, 1);
        loser.self.settings.autoRetaliateEnabled = false;
        await attack(winner, name);
        await loser.until(() => isDying(loser.self), 80);
        await loser.until(() => !isDying(loser.self));
        for (const spy of spies) {
            const played = spy.mock.calls.map(([animation]) => (typeof animation === 'number' ? animation : animation!.id));
            seen[spy.getMockName() as 'winner' | 'loser'].push(...played);
            spy.mockRestore();
        }
        await time.advance(2);
        return seen;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2566 });
        scene.placePlayer({ at: { x: 2953, y: 3224 } });
        scene.placeSecondPlayer({ at: { x: 2954, y: 3224 } });
        const begun = await scene.begin();
        player = begun.player;
        friend = begun.second!;
        time = begun.time;
        host = new AtHome(scene, player, time);
        guest = new AtHome(scene, friend, time, GUEST);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has a rack with all it takes', async () => {
        await settle('boxing_ring');
        for (const [line, key] of [
            ['Red boxing gloves', GLOVES],
            ['Wooden sword', 'rs:wooden_sword'],
        ]) {
            await host.use(Id.rack, 'Search');
            await host.choose(line);
            await time.advance(1);
            expect(host.held(key)).toBe(1);
        }
    });

    it('lets nobody box with more on than gloves, and lets them in with those', async () => {
        await settle('boxing_ring');
        wear(host.self, HEAD, 'rs:bronze_full_helm');
        await host.use(Id.boxingRopes[0], 'Climb-over');
        await time.advance(6);
        expect(await host.chat()).toContain("You can't wear weapons or armour in the boxing ring (except boxing gloves).");
        expect(isInRing(host.self)).toBe(false);
        wear(host.self, HEAD, null);
        wear(host.self, HAND, GLOVES);
        await host.use(Id.boxingRopes[0], 'Climb-over');
        await host.until(() => isInRing(host.self));
        await time.advance(3);
        // Nobody teleports out of it
        expect(host.self.teleport(new Position(3222, 3218, 0))).toBe(false);
        expect(homeOf(host.self)).toBeDefined();
        // Out over the ropes, and in again
        await host.use(Id.boxingRopes[0], 'Climb-over');
        await host.until(() => !isInRing(host.self));
        expect(homeOf(host.self)).toBeDefined();
    });

    it('is a fight to the end, and the loser stands elsewhere in the room with all they had', async () => {
        await settle('boxing_ring');
        for (const who of [host, guest]) {
            wear(who.self, HAND, GLOVES);
            who.self.giveItem('rs:lobster');
            await who.use(Id.boxingRopes[0], 'Climb-over');
            await who.until(() => isInRing(who.self));
            await time.advance(3);
        }
        const seen = await beat(player, guest, GUEST);
        expect(seen.winner).toContain(Anim.jab);
        expect(isInRing(guest.self)).toBe(false);
        expect(homeOf(guest.self)).toBe(homeOf(host.self));
        expect(spot(guest.self).every(at => at >= 0 && at < 8)).toBe(true);
        expect([guest.held('rs:lobster'), guest.self.equipment.items[HAND]?.itemId]).toEqual([1, gameId(GLOVES)]);
        expect(hitpointsOf(guest.self)).toBe(maxHitpointsOf(guest.self));
        expect(isInRing(host.self)).toBe(true);
        expect(await guest.chat()).not.toContain('Oh dear, you are dead!');
        // Out of the ring nobody is offered a fight, wherever in the room they were put: that is by a chance no seed reaches
        expect(await offeredOn(friend, HOST)).not.toContain('Attack');
    });

    it('keeps each on their own pedestal, to shoot and not to strike', async () => {
        await settle('ranging_pedestals');
        // Beside a barrier of each: north-west and south-east in the room
        put(host.self, { x: 2, y: 4 });
        put(guest.self, { x: 5, y: 1 });
        await time.advance(2);
        for (const who of [host, guest]) {
            const barriers = await who.see(Id.barrier);
            const near = barriers.sort(
                (one, other) =>
                    Math.hypot(one.at.x - who.self.position.x, one.at.y - who.self.position.y) -
                    Math.hypot(other.at.x - who.self.position.x, other.at.y - who.self.position.y),
            )[0];
            await (who === host ? player : friend).click(near.ref, 'Walk-through');
            await time.advance(5);
        }
        expect([spot(host.self), spot(guest.self)]).toEqual([
            [2, 5],
            [5, 2],
        ]);
        await attack(player, GUEST);
        await time.advance(3);
        expect(await host.chat()).toContain('Melee has been turned off for this duel.');
        wear(host.self, HAND, 'rs:shortbow');
        host.self.equipment.set(equipmentIndex('quiver'), { itemId: gameId('rs:bronze_arrow'), amount: 200 });
        host.self.equipmentChanged();
        await beat(player, guest, GUEST);
        expect(spot(guest.self)).not.toEqual([5, 2]);
        expect(homeOf(guest.self)).toBe(homeOf(host.self));
        expect(spot(host.self)).toEqual([2, 5]);
    });

    it('is a beam to walk along, and to be knocked off by a blow that lands, sooner or later', async () => {
        await settle('balance_beam');
        put(host.self, { x: 1, y: 5 });
        put(guest.self, { x: 6, y: 5 });
        await time.advance(2);
        await host.use(Id.beam, 'Stand-on');
        await time.advance(5);
        expect(await host.chat()).toContain('You should get on the balance beam at one end.');
        await host.use(Id.ends[0], 'Stand-on');
        await time.advance(5);
        expect(await host.chat()).toContain('You must have a pugel stick to fight on the balance beam.');
        for (const [who, end] of [
            [host, Id.ends[0]],
            [guest, Id.ends[1]],
        ] as const) {
            who.self.giveItem(PUGEL);
            await who.use(end, 'Stand-on');
            await time.advance(4);
            expect(who.self.equipment.items[HAND]?.itemId).toBe(gameId(PUGEL));
            expect(who.held(PUGEL)).toBe(1);
        }
        expect([spot(host.self), spot(guest.self)]).toEqual([
            [2, 5],
            [5, 5],
        ]);
        // Along it, from either end, until they stand side by side
        const apart = (): number => spot(guest.self)[0] - spot(host.self)[0];
        // A blow with two tiles between them: nobody recorded one. It strikes nothing, and brings nobody off the beam
        const whole = hitpointsOf(guest.self);
        await attack(player, GUEST);
        await time.advance(6);
        expect([spot(host.self)[1], spot(guest.self)]).toEqual([5, [5, 5]]);
        expect(host.self.equipment.items[HAND]?.itemId).toBe(gameId(PUGEL));
        expect(hitpointsOf(guest.self)).toBe(whole);
        // The one all the way along, as far as the other lets them
        await host.use(Id.beam, 'Stand-on');
        await time.advance(4);
        const [far] = (await guest.see(Id.beam)).sort((one, other) => one.at.x - other.at.x);
        await clickInView(friend, time, far.ref, 'Stand-on');
        await time.advance(4);
        expect(apart()).toBe(1);
        host.self.settings.autoRetaliateEnabled = true;
        guest.self.settings.autoRetaliateEnabled = true;
        const bashes = jest.spyOn(host.self, 'playAnimation');
        const sounds = jest.spyOn(activeWorld, 'playLocationSound');
        await attack(player, GUEST);
        const isUp = ({ self }: AtHome): boolean => self.equipment.items[HAND]?.itemId === gameId(PUGEL);
        for (let tick = 0; tick < 6000 && isUp(host) && isUp(guest); tick += 4) {
            await time.advance(4);
            [host, guest].filter(isUp).forEach(({ self }) => setHitpoints(self, maxHitpointsOf(self)));
        }
        const [down, up] = isUp(host) ? [guest, host] : [host, guest];
        expect([isUp(down), isUp(up)]).toEqual([false, true]);
        expect(bashes.mock.calls.map(([animation]) => (typeof animation === 'number' ? animation : animation!.id))).toContain(Anim.bash);
        bashes.mockRestore();
        // land_flat, once, and to be heard five tiles off
        const falls = sounds.mock.calls.filter(([, , sound]) => sound === 2469);
        expect(falls.map(([, , , , distance]) => distance)).toEqual([5]);
        sounds.mockRestore();
        // Beside the beam, with all they had, and not dead
        expect(spot(down.self)[1]).not.toBe(5);
        expect(down.held(PUGEL)).toBe(1);
        expect(isDying(down.self)).toBe(false);
        const heard = await down.hears(async () => {
            await up.use(Id.ends[0], 'Get-down');
            await time.advance(4);
        });
        // jump, for the one beside the beam too
        expect(heard.map(({ id }) => id)).toContain(2461);
        expect(spot(up.self)[1]).not.toBe(5);
        expect(up.self.equipment.items[HAND]).toBeNull();
    }, 900_000);

    it('takes nothing from a guest who is sent away as they fall', async () => {
        await settle('boxing_ring');
        guest.self.giveItem('rs:lobster');
        const home = homeOf(host.self)!;
        dealDamage(guest.self, { damage: 500, unowned: true, atOnce: true });
        await time.advance(2);
        expect(isDying(guest.self)).toBe(true);
        expelGuests(home);
        for (let tick = 0; tick < 15 && homeOf(guest.self); tick++) {
            await time.advance(1);
        }
        await time.advance(3);
        expect([homeOf(guest.self), isDying(guest.self), guest.held('rs:lobster')]).toEqual([undefined, false, 1]);
        const ground = (await friend.look(5)).groundItems.map(({ id }) => id);
        expect(ground).not.toContain(gameId('rs:lobster'));
    });

    it('keeps its gloves and pugels in the house', async () => {
        await settle('boxing_ring');
        wear(guest.self, HAND, GLOVES);
        guest.self.giveItem(PUGEL);
        guest.self.giveItem('rs:lobster');
        guest.self.arena!.close();
        await time.advance(2);
        expect(homeOf(guest.self)).toBeUndefined();
        expect([guest.self.equipment.items[HAND], guest.held(PUGEL), guest.held('rs:lobster')]).toEqual([null, 0, 1]);
    });
});
