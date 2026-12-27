import { findItem } from '@engine/config/config-handler';
import { equipmentIndex } from '@engine/config/item-config';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { STILL_FROZEN } from '@plugins/combat/core/frozen';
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
    /** The movements of whoever struck last. */
    let itsMoves: number[] = [];
    const struckBy = async (key: string): Promise<number> => {
        const npc = await scene.world.spawnNpc(key, new Position(self().position.x + 1, self().position.y, 0), 'WEST', 0, self().instance, {
            respawn: false,
        });
        const before = self().skills.hitpoints.level;
        const { turnOn } = await import('@plugins/combat/core/turn-on');
        turnOn(npc, self());
        itsMoves = [];
        for (let tick = 0; tick < 12 && self().skills.hitpoints.level === before; tick++) {
            const { observations } = await time.advance(1);
            itsMoves.push(
                ...observations.filter(o => o.type === 'npc.animation' && o.index === npc.worldIndex).map(o => Number(o.animation)),
            );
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
            quests: { 'rs:skippy_and_the_mogres': 'complete' },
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
        // Another at once is not thrown, and nothing is said of it: the player is held till the mogre is there
        const { x, y } = self().position;
        await use('rs:fishing_explosive:6664', SPOT);
        for (let tick = 0; tick < 8 && !near('rs:mogre'); tick++) {
            await time.advance(1);
        }
        expect(scene.world.currentTick - thrown).toBe(5);
        expect(near('rs:mogre')!.initialPosition).toMatchObject({ x: 2983, y: 3113 });
        await time.advance(1);
        expect(await messages()).toContain('...and a Mogre appears!');
        await time.advance(5);
        expect(scene.world.npcList.filter(npc => npc?.exists && npc.key === 'rs:mogre')).toHaveLength(1);
        expect(count('rs:fishing_explosive:6664')).toBe(1);
        expect((await messages()).filter(line => line.startsWith('You hurl'))).toHaveLength(1);
        expect(await messages()).not.toContain('There is already one Mogre attacking you!');
        expect(self().position).toMatchObject({ x, y });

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

    it('keeps the mogre ashore theirs for whoever leaves the world and comes back', async () => {
        const ashore = () => scene.world.npcList.filter(npc => npc?.exists && npc.key === 'rs:mogre');
        const from = self().position.copy();
        self().teleport(new Position(SHORE.x, SHORE.y, 0));
        await time.advance(3);
        await pack('rs:fishing_explosive:6664', 'rs:fishing_explosive:6664');
        await use('rs:fishing_explosive:6664', SPOT);
        for (let tick = 0; tick < 12 && !ashore().length; tick++) {
            await time.advance(1);
        }
        await scene.relog(time);
        expect(ashore()).toHaveLength(1);
        await player.openTab(3);
        await use('rs:fishing_explosive:6664', SPOT);
        await time.advance(8);
        expect(ashore()).toHaveLength(1);
        expect(count('rs:fishing_explosive:6664')).toBe(1);
        ashore()[0]!.despawn();
        self().teleport(from);
        await time.advance(3);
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
        // It bit without a movement until 27 December 2026
        expect(itsMoves).toEqual([143]);
    });

    it.each([
        ['holds their head at each howl of a cave horror', undefined, 2835, [4237]],
        [
            'covers their ears at each howl when they wear the icon, and blocks its other blows',
            'rs:witchwood_icon',
            4434,
            [4234, 4235, 4237],
        ],
    ])('has a player who %s', async (_, icon, moves, attacks) => {
        const HOWL = 4237;
        const UNARMED_BLOCK = 424;
        const { turnOn } = await import('@plugins/combat/core/turn-on');
        const { autoRetaliateEnabled } = self().settings;
        self().settings.autoRetaliateEnabled = false;
        self().inventory.clear();
        self().equipment.clear();
        if (icon) {
            self().equipment.set(equipmentIndex('neck'), { itemId: id(icon), amount: 1 });
        }
        const at = new Position(self().position.x + 1, self().position.y, 0);
        const horror = await scene.world.spawnNpc('rs:cave_horror', at, 'WEST', 0, self().instance, { respawn: false });
        turnOn(horror, self());
        const its = new Map<number, number>();
        const own = new Map<number, number>();
        for (let turn = 0; turn < 20; turn++) {
            self().skills.setLevel('hitpoints', 80);
            for (const { type, tick, index, animation, id: movement } of (await time.advance(4)).observations) {
                if (type === 'npc.animation' && index === horror.worldIndex) its.set(tick, Number(animation));
                if (type === 'self.animation') own.set(tick, Number(movement));
            }
        }
        horror.despawn();
        self().settings.autoRetaliateEnabled = autoRetaliateEnabled;
        await time.advance(2);
        expect([...new Set(its.values())].sort()).toEqual(attacks);
        expect([...its].map(([tick]) => [tick, own.get(tick)])).toEqual(
            [...its].map(([tick, attack]) => [tick, attack === HOWL ? moves : UNARMED_BLOCK]),
        );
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
        expect(freeze).toHaveBeenCalledWith(12, STILL_FROZEN);
        expect(freeze.mock.calls.length).toBeLessThan(20);
    });

    it("has a cave horror on every tile of Mos Le'Harmless Cave the game gives it, each with room to stand", async () => {
        const spawns = (await import('../../data/config/npc-spawns/mosleharmless/cave-horrors.json')).default;
        const { activeWorld } = await import('@engine/world');
        expect(spawns).toHaveLength(70);
        const shut = spawns.filter(({ spawn_x: x, spawn_y: y }) =>
            [0, 1].some(dx => [0, 1].some(dy => activeWorld.chunkManager.getTile(new Position(x + dx, y + dy, 0))?.blocked)),
        );
        expect(shut).toEqual([]);
    });

    describe("the killerwatts' plane", () => {
        const RIFT = 'object:11355@3110,3362';

        it('has no rift to enter before Ernest is himself again', async () => {
            self().teleport(new Position(3110, 3364, 2));
            await time.advance(4);
            const menu = await player.menuFor(RIFT).catch(() => null);
            expect(menu?.options ?? []).not.toContain('Enter');
        });

        it('lies through the rift, past two warnings for a player without boots', async () => {
            self().setQuestProgress('rs:ernest_the_chicken', 'complete');
            await time.advance(3);
            self().interfaceState.closeAllSlots();
            const { Conversation } = await import('./util/conversation');
            await clickInView(player, time, RIFT, 'Enter');
            const said = (
                await new Conversation(player, time).through(
                    ['Yes I still want to go in.', "Thanks for the warning, but I'm not scared of any monster."],
                    120,
                )
            ).join(' ');
            expect(said).toContain('there are flashing lights and strobe effects on the other side');
            expect(said).toContain("Ok. Just don't say I didn't warn you");
            await time.advance(2);
            expect(self().position).toMatchObject({ x: 2677, y: 5215, level: 2 });
        });

        it('has a ball that turns on whoever strikes it, and shocks one without boots', async () => {
            // Out on the plane: the portal home fills the tiles to the east
            const at = new Position(self().position.x - 1, self().position.y, 2);
            const ball = await scene.world.spawnNpc('rs:killerwatt:3202', at, 'WEST', 0, self().instance, { respawn: false });
            const shocked = jest.spyOn(self(), 'playAnimation');
            await time.advance(2);
            await clickInView(player, time, ref(ball), 'Attack');
            for (let tick = 0; tick < 12 && ball.key !== 'rs:killerwatt'; tick++) {
                await time.advance(1);
            }
            expect(ball.key).toBe('rs:killerwatt');
            let most = 0;
            for (let tick = 0; tick < 200 && most <= 8; tick++) {
                ball.skills.setLevel('hitpoints', 51);
                self().skills.setLevel('hitpoints', 80);
                await time.advance(1);
                most = Math.max(most, 80 - self().skills.hitpoints.level);
            }
            expect(most).toBeGreaterThan(8);
            expect(shocked.mock.calls.some(([animation]) => animation === 3170)).toBe(true);

            // Left alone, it is a ball again
            self().teleport(new Position(3110, 3363, 2));
            for (let tick = 0; tick < 20 && ball.key !== 'rs:killerwatt:3202'; tick++) {
                await time.advance(1);
            }
            expect(ball.key).toBe('rs:killerwatt:3202');
            ball.despawn();
        });
    });
});
