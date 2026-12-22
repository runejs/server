import { findItem } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/** Slayer monsters that come only when called, or that hurt a player who comes without what protects them. */
describe('Slayer monsters', () => {
    const SHORE = { x: 2991, y: 3115 };
    const SPOT = 'object:10087@2982,3113';
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const id = (key: string) => findItem(key)!.gameId;
    const count = (key: string) => self().inventory.items.reduce((sum, item) => sum + (item?.itemId === id(key) ? item.amount : 0), 0);
    const messages = async () => (await player.look(0)).chat.map(line => line.text);
    const near = (key: string): Npc | undefined =>
        scene.world.npcList.find(npc => npc?.exists && npc.key === key && npc.position.withinInteractionDistance(self().position, 14));
    const ref = (npc: Npc) => `npc:${npc.worldIndex}`;
    const pack = async (...keys: string[]) => {
        self().inventory.clear();
        keys.forEach(key => self().giveItem(key));
        await player.openTab(3);
        await time.advance(1);
    };
    /** Turns the camera until the thing is on screen, as a player looks round for it. */
    const lookAt = async (on: string) => {
        for (let turn = 0; turn < 24; turn++) {
            if (await player.menuFor(on).catch(() => null)) {
                return;
            }
            await player.camera('left', 20);
            await time.advance(1);
        }
        throw new Error(`${on} never comes into view`);
    };
    const use = async (key: string, on: string) => {
        if (!on.startsWith('item:')) {
            await lookAt(on);
        }
        await player.click(`item:${self().inventory.findIndex(id(key))}`, 'Use');
        await time.advance(1);
        const row = (await player.menuFor(on)).menu.find(each => each.option.startsWith('Use'))!;
        await player.click(on, row.option);
    };
    /** Puts a monster beside the player, set on them, and gives its hits until it has struck. */
    const struckBy = async (key: string): Promise<number> => {
        const npc = await scene.world.spawnNpc(key, new Position(self().position.x + 1, self().position.y, 0), 'WEST', 0, self().instance, {
            respawn: false,
        });
        const before = self().skills.hitpoints.level;
        const { turnOn } = await import('@plugins/combat/core/turn-on');
        turnOn(npc, self());
        for (let tick = 0; tick < 12 && self().skills.hitpoints.level === before; tick++) {
            await time.advance(1);
        }
        const lost = before - self().skills.hitpoints.level;
        npc.despawn();
        self().skills.setLevel('hitpoints', 80);
        await time.advance(2);
        return lost;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 211 });
        scene.placePlayer({
            at: SHORE,
            skills: { slayer: 80, hitpoints: 80, defence: 1, attack: 70, strength: 70, ranged: 70 },
        });
        ({ player, time } = await scene.begin());
        self().inventory.clear();
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("has every animation it shows in the client's cache", async () => {
        for (const animation of [929, 3329, 3331, 3335, 4237]) {
            expect((await player.animation(animation)) as { exists: boolean }).toMatchObject({ exists: true });
        }
    });

    it('draws a mogre out of the water with a fishing explosive, five ticks after the throw', async () => {
        await pack('rs:fishing_explosive:6664', 'rs:fishing_explosive:6664');
        await use('rs:fishing_explosive:6664', SPOT);
        for (let tick = 0; tick < 6 && !(await messages()).includes('You hurl the shuddering vial into the water...'); tick++) {
            await time.advance(1);
        }
        expect(count('rs:fishing_explosive:6664')).toBe(1);
        const thrown = scene.world.currentTick;
        for (let tick = 0; tick < 8 && !near('rs:mogre'); tick++) {
            await time.advance(1);
        }
        expect(scene.world.currentTick - thrown).toBe(5);
        expect(near('rs:mogre')!.initialPosition).toMatchObject({ x: 2983, y: 3113 });
        await time.advance(1);
        expect(await messages()).toContain('...and a Mogre appears!');

        // One at a time: the second explosive stays in the pack
        await use('rs:fishing_explosive:6664', SPOT);
        await time.advance(3);
        expect(await messages()).toContain('There is already one Mogre attacking you!');
        expect(count('rs:fishing_explosive:6664')).toBe(1);
    });

    it('loses the mogre to the water once it has nobody to fight', async () => {
        const mogre = near('rs:mogre')!;
        self().teleport(new Position(3222, 3218, 0));
        for (let tick = 0; tick < 135 && mogre.exists; tick++) {
            await time.advance(1);
        }
        expect(mogre.exists).toBe(false);
        await time.advance(2);
        expect(await messages()).toContain('Splash! The Mogre dives back into the water to search for fish.');
    });

    it('turns picked fungi into a zygomite, which only fungicide finishes', async () => {
        await pack('rs:fungicide_spray_10');
        const at = new Position(self().position.x + 1, self().position.y, 0);
        const fungus = await scene.world.spawnNpc('rs:fungi', at, 'WEST', 0, self().instance, { respawn: false });
        await time.advance(2);
        await clickInView(player, time, ref(fungus), 'Pick');
        for (let tick = 0; tick < 8 && fungus.key !== 'rs:zygomite'; tick++) {
            await time.advance(1);
        }
        expect(fungus.key).toBe('rs:zygomite');
        await time.advance(1);

        // Too strong for it yet: a charge goes, and it stands
        await use('rs:fungicide_spray_10', ref(fungus));
        await time.advance(3);
        expect([fungus.exists, count('rs:fungicide_spray_9')]).toEqual([true, 1]);
        fungus.skills.setLevel('hitpoints', 8);
        await use('rs:fungicide_spray_9', ref(fungus));
        for (let tick = 0; tick < 10 && fungus.exists; tick++) {
            await time.advance(1);
        }
        expect(fungus.exists).toBe(false);
        expect(await messages()).toContain('The Zygomite is covered in fungicide. It bubbles away to nothing!');
        expect(count('rs:fungicide_spray_8')).toBe(1);
    });

    it('uses one bag of salt from a stack on a rockslug', async () => {
        await pack('rs:bag_of_salt', 'rs:bag_of_salt', 'rs:bag_of_salt');
        expect(count('rs:bag_of_salt')).toBe(3);
        const at = new Position(self().position.x + 1, self().position.y, 0);
        const slug = await scene.world.spawnNpc('rs:rockslug', at, 'WEST', 0, self().instance, { respawn: false });
        slug.skills.setLevel('hitpoints', 3);
        await time.advance(2);
        await use('rs:bag_of_salt', ref(slug));
        for (let tick = 0; tick < 8 && slug.exists; tick++) {
            await time.advance(1);
        }
        expect([slug.exists, count('rs:bag_of_salt')]).toEqual([false, 2]);
    });

    it('fills the spray again with fungicide', async () => {
        await pack('rs:fungicide', 'rs:fungicide_spray_0');
        await use('rs:fungicide', `item:${self().inventory.findIndex(id('rs:fungicide_spray_0'))}`);
        await time.advance(2);
        expect([count('rs:fungicide_spray_10'), count('rs:fungicide')]).toEqual([1, 0]);
    });

    it("takes a tenth of a player's Hitpoints with a howl, and an eighth with a feverish bite", async () => {
        self().skills.setLevel('hitpoints', 80);
        expect(await struckBy('rs:cave_horror')).toBe(8);
        expect(await struckBy('rs:fever_spider')).toBe(10);
    });

    it('spares a player in Slayer gloves the eighth', async () => {
        self().equipment.set(9, { itemId: id('rs:slayer_gloves:6720'), amount: 1 });
        expect(await struckBy('rs:fever_spider')).toBeLessThanOrEqual(4);
    });

    it('breathes ice on a player beside it: a tenth of the harm behind an elemental shield, and now and then it holds them', async () => {
        const { turnOn } = await import('@plugins/combat/core/turn-on');
        self().inventory.clear();
        self().equipment.set(9, null);
        const at = new Position(self().position.x + 1, self().position.y, 0);
        const wyvern = await scene.world.spawnNpc('rs:skeletal_wyvern', at, 'WEST', 0, self().instance, { respawn: false });
        const seen: { tick: number; animation: number }[] = [];
        const animate = wyvern.playAnimation.bind(wyvern);
        wyvern.playAnimation = animation => {
            seen.push({ tick: scene.world.currentTick, animation: Number(typeof animation === 'number' ? animation : animation?.id) });
            animate(animation);
        };
        const graphics = jest.spyOn(self(), 'playGraphics');
        const freeze = jest.spyOn(self(), 'freeze');

        const breaths = async (count: number): Promise<number[]> => {
            const taken: number[] = [];
            for (let tick = 0; tick < 600 && taken.length < count; tick++) {
                self().skills.setLevel('hitpoints', 80);
                turnOn(wyvern, self());
                const before = seen.filter(each => each.animation === 2988).length;
                await time.advance(1);
                if (seen.filter(each => each.animation === 2988).length > before) {
                    self().skills.setLevel('hitpoints', 80);
                    await time.advance(1);
                    taken.push(80 - self().skills.hitpoints.level);
                }
            }
            return taken;
        };
        const bare = await breaths(16);
        self().equipment.set(5, { itemId: id('rs:elemental_shield'), amount: 1 });
        const shielded = await breaths(16);
        wyvern.despawn();

        expect([bare.length, shielded.length]).toEqual([16, 16]);
        expect(Math.max(...bare)).toBeGreaterThan(20);
        expect(Math.max(...bare)).toBeLessThanOrEqual(54);
        expect(Math.max(...shielded)).toBeLessThanOrEqual(10);
        // Its impact with every breath, and with no iceball
        expect(graphics.mock.calls.filter(([graphic]) => typeof graphic === 'object' && graphic.id === 502)).toHaveLength(32);
        expect(freeze).toHaveBeenCalledWith(11);
        expect(freeze.mock.calls.length).toBeLessThan(20);
    });
});
