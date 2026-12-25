import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { turnOn } from '@plugins/combat/core/turn-on';
import type { Observation } from './clock';
import { Scene } from './scene';

/**
 * The Chaos Elemental's three attacks (world/chaos-elemental/chaos-elemental.plugin.ts) in a long fight at its place in
 * the Wilderness: Discord (557) hurts, Madness (551) takes one worn thing into the pack as it lands, Confusion (554) moves
 * the player; with a full pack Madness takes nothing.
 */
const NEAR = { x: 3261, y: 3922 };
const WORN = { main_hand: 1277, head: 1139, torso: 1117, legs: 1075, off_hand: 1173 };
const [DISCORD, MADNESS, CONFUSION] = [557, 551, 554];
const TICKS = 260;

interface Taken {
    tick: number;
    worn: number;
    pack: number;
}
interface Fight {
    scene: Scene;
    seen: Observation[];
    taken: Taken[];
    moved: { tick: number; fromIt: number; far: number }[];
}

const wornBy = (player: Player): number => player.equipment.items.filter(Boolean).length;
const packOf = (player: Player): number => player.inventory.items.filter(Boolean).length;

/** Fights it for a while, doing nothing back, noting each tick on which something worn came off or the player was moved. */
const fight = async (seed: number, inventory: { itemId: number; amount: number }[]): Promise<Fight> => {
    const scene = await Scene.create({ seed, leaveOutNpcSpawns: [] });
    const equipment = Object.fromEntries(Object.entries(WORN).map(([slot, itemId]) => [slot, { itemId, amount: 1 }]));
    scene.placePlayer({
        at: NEAR,
        skills: { hitpoints: 99, defence: 99 },
        equipment,
        inventory,
        settings: { autoRetaliateEnabled: false },
    });
    const { time } = await scene.begin();
    const me = scene.world.findPlayer(scene.username)!;
    me.skills.setLevel('hitpoints', 60000);
    const it = activeWorld.npcList.find(npc => npc?.exists && npc.key === 'rs:chaos_elemental') as Npc;
    turnOn(it, me);
    const seen: Observation[] = [];
    const taken: Taken[] = [];
    const moved: Fight['moved'] = [];
    let worn = wornBy(me);
    let at = me.position.copy();
    for (let i = 0; i < TICKS; i++) {
        const { observations } = await time.advance(1);
        seen.push(...observations);
        const tick = Number(observations[observations.length - 1]?.tick ?? 0);
        if (wornBy(me) !== worn) {
            taken.push({ tick, worn: worn - wornBy(me), pack: packOf(me) });
            worn = wornBy(me);
        }
        const far = Math.max(Math.abs(me.position.x - at.x), Math.abs(me.position.y - at.y));
        if (far > 0) {
            moved.push({ tick, far, fromIt: Math.max(Math.abs(me.position.x - it.position.x), Math.abs(me.position.y - it.position.y)) });
            at = me.position.copy();
        }
        if (!it.interaction.active) turnOn(it, me);
    }
    return { scene, seen, taken, moved };
};
const flights = (seen: Observation[], graphic: number) =>
    seen.filter(o => o.type === 'message.CreateProjectile' && Number(o.gfxId) === graphic).length;

describe('the Chaos Elemental fought for a while', () => {
    let fought: Fight;

    beforeAll(async () => {
        fought = await fight(647, []);
    }, 300_000);

    afterAll(async () => {
        await fought.scene.destroy();
    });

    it('casts all three, Discord the most', () => {
        const [discord, madness, confusion] = [DISCORD, MADNESS, CONFUSION].map(graphic => flights(fought.seen, graphic));
        expect(madness).toBeGreaterThan(0);
        expect(confusion).toBeGreaterThan(0);
        // Three turns in five: of some sixty, more than the other two together is asking too much of the dice
        expect(discord).toBeGreaterThan(Math.max(madness, confusion));
    });

    it('takes one worn thing at a time into the pack with Madness', () => {
        expect(fought.taken.length).toBeGreaterThan(0);
        expect(fought.taken.map(each => each.worn)).toEqual(fought.taken.map(() => 1));
        expect(fought.taken.map(each => each.pack)).toEqual(fought.taken.map((_, i) => i + 1));
        expect(fought.taken.length).toBe(Math.min(flights(fought.seen, MADNESS), Object.keys(WORN).length));
    });

    it('moves the player to between three and ten tiles from it with Confusion, and hurts them no more than 28 with Discord', () => {
        expect(fought.moved.length).toBeGreaterThan(0);
        for (const move of fought.moved) {
            expect(move.fromIt).toBeGreaterThanOrEqual(3);
            // Ten from where it stood, and it may have taken a step since
            expect(move.fromIt).toBeLessThanOrEqual(11);
        }
        const hits = fought.seen.filter(o => o.type === 'self.hit').map(o => Number(o.damage));
        expect(Math.max(...hits)).toBeGreaterThan(0);
        expect(Math.max(...hits)).toBeLessThanOrEqual(28);
    });
});

describe('the Chaos Elemental fought with a full pack', () => {
    let fought: Fight;

    beforeAll(async () => {
        // Twenty-eight spinach rolls: nothing has room to come off
        fought = await fight(
            653,
            Array.from({ length: 28 }, () => ({ itemId: 1969, amount: 1 })),
        );
    }, 300_000);

    afterAll(async () => {
        await fought.scene.destroy();
    });

    it('takes nothing off with Madness', () => {
        expect(flights(fought.seen, MADNESS)).toBeGreaterThan(0);
        expect(fought.taken).toEqual([]);
    });
});
