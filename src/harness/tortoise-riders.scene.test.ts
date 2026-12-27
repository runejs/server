import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { setHitpoints } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * A war tortoise killed through the client: it falls its own way, and its archer, driver and mage stand there and call out in the tick it is
 * gone, then fight whoever killed it one after the other, whatever their level (npcs/gnome-stronghold/tortoise-riders.plugin.ts; tip.it, October
 * 2006, and OSRS 4155). Until 27 December 2026 it fell as a man does and nobody came off it.
 */
/** A field with nothing built on it, south of Hemenster: each lands where they should only if nothing is in the way. */
const AT = { x: 2604, y: 3376 };
const TORTOISE = { x: AT.x + 3, y: AT.y - 1 };
const FALLS = 3962;
const FALL_SOUND = 460;
const GNOME_FALLS = 196;
const RIDERS = [
    { key: 'rs:gnome_archer', at: [2, 2], cries: 'Argh!', strikes: 190 },
    { key: 'rs:gnome_mage', at: [0, 0], cries: 'Attack the infidel!', strikes: 3968 },
    { key: 'rs:gnome_driver', at: [2, -1], cries: "Nooooo! Dobbie's dead!", strikes: 3969 },
];

describe('a war tortoise', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let tortoise: Npc;
    let seen: Observation[];
    let riders: Npc[];
    const self = () => scene.world.findPlayer(scene.username)!;
    const named = (key: string): Npc =>
        scene.world.npcList.find(npc => npc?.exists && npc.key === key && npc.instance === self().instance)!;
    const kill = (npc: Npc): void => {
        setHitpoints(npc, 1);
        dealDamage(npc, { source: self(), damage: 1 });
    };
    /** Plays on, with the player kept alive, and gives back which of the riders struck. */
    const strikers = async (ticks: number): Promise<string[]> => {
        const struck = new Set<string>();
        for (let tick = 0; tick < ticks; tick++) {
            setHitpoints(self(), 99);
            for (const o of (await time.advance(1)).observations) {
                const rider = o.type === 'npc.animation' && riders.findIndex(({ worldIndex }) => worldIndex === o.index);
                if (typeof rider === 'number' && rider >= 0 && Number(o.animation) === RIDERS[rider].strikes) struck.add(RIDERS[rider].key);
            }
        }
        return [...struck];
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 4155 });
        // Far above twice the riders' level: whom others of level 5 would let be
        scene.placePlayer({
            at: AT,
            skills: { attack: 99, strength: 99, hitpoints: 99, defence: 99 },
            settings: { autoRetaliateEnabled: false },
        });
        scene.removeNpcsInView(AT);
        tortoise = (await scene.spawnNpc('rs:tortoise', TORTOISE, 'WEST', { respawn: false })) as Npc;
        ({ player, time } = await scene.begin());
        await clickInView(player, time, `npc:${tortoise.worldIndex}`, 'Attack');
        await time.until({ observation: 'npc.hit', where: { index: tortoise.worldIndex }, maxTicks: 20 });
        kill(tortoise);
        seen = [];
        for (let tick = 0; tick < 8 && tortoise.exists; tick++) {
            seen.push(...(await time.advance(1)).observations);
        }
        riders = RIDERS.map(({ key }) => named(key));
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('falls its own way, heard', () => {
        const fall = seen.find(o => o.type === 'npc.animation' && o.index === tortoise.worldIndex && o.animation === FALLS)!;
        expect(fall).toBeDefined();
        expect(seen.some(o => o.type === 'message.PlaySound' && o.soundId === FALL_SOUND && o.tick === fall.tick)).toBe(true);
        expect(seen.filter(o => o.type === 'npc.chat').map(({ tick }) => tick)).toEqual(RIDERS.map(() => Number(fall.tick) + 2));
    });

    it('leaves its three riders where it stood, each with a cry', () => {
        const { x, y } = tortoise.position;
        expect(riders.map(rider => [rider.key, rider.initialPosition.x - x, rider.initialPosition.y - y])).toEqual(
            RIDERS.map(({ key, at }) => [key, ...at]),
        );
        expect(riders.map(({ worldIndex }) => seen.find(o => o.type === 'npc.chat' && o.index === worldIndex)?.text)).toEqual(
            RIDERS.map(({ cries }) => cries),
        );
    });

    it('is avenged by one after the other: the archer, and the next once the last is dead', async () => {
        const order: string[] = [];
        while (order.length < RIDERS.length) {
            const [striker, ...others] = await strikers(12);
            expect([striker, others]).toEqual([expect.any(String), []]);
            order.push(striker);
            const rider = riders[RIDERS.findIndex(({ key }) => key === striker)];
            kill(rider);
            const fell: Observation[] = [];
            for (let tick = 0; tick < 6 && rider.exists; tick++) {
                setHitpoints(self(), 99);
                fell.push(...(await time.advance(1)).observations);
            }
            expect(rider.exists).toBe(false);
            expect(fell.some(o => o.type === 'npc.animation' && o.index === rider.worldIndex && o.animation === GNOME_FALLS)).toBe(true);
        }
        expect(order[0]).toBe('rs:gnome_archer');
        expect(new Set(order).size).toBe(RIDERS.length);
    }, 240_000);

    it('left big bones, and each rider its own', () => {
        const lying = [...self().instance.chunkModifications.values()]
            .flatMap(chunk => [...chunk.mods.values()])
            .flatMap(({ worldItems }) => worldItems?.map(({ itemId }) => itemId) ?? []);
        expect(lying.filter(itemId => itemId === gameId('rs:bones_big'))).toHaveLength(1);
        expect(lying.filter(itemId => itemId === gameId('rs:bones'))).toHaveLength(RIDERS.length);
    });
});

describe("a war tortoise's riders", () => {
    it('go once they have nobody left to fight', async () => {
        const scene = await Scene.create({ seed: 4156 });
        try {
            scene.placePlayer({ at: AT, skills: { hitpoints: 99, defence: 99 }, settings: { autoRetaliateEnabled: false } });
            scene.removeNpcsInView(AT);
            const tortoise = (await scene.spawnNpc('rs:tortoise', TORTOISE, 'WEST', { respawn: false })) as Npc;
            const { time } = await scene.begin();
            const self = scene.world.findPlayer(scene.username)!;
            setHitpoints(tortoise, 1);
            dealDamage(tortoise, { source: self, damage: 1 });
            const riders = () => scene.world.npcList.filter(npc => npc?.exists && RIDERS.some(({ key }) => key === npc.key));
            await time.advance(5);
            expect(riders()).toHaveLength(RIDERS.length);
            self.teleport(self.position.copy().setX(AT.x + 40));
            for (let tick = 0; tick < 135; tick += 5) {
                await time.advance(5);
            }
            expect(riders()).toHaveLength(0);
        } finally {
            await scene.destroy();
        }
    }, 240_000);
});
