import type { Npc } from '@engine/world/actor/npc';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';

/**
 * A spell and an arrow at somebody whose tile the player stands on: they step off to a tile beside them, and shoot from there, as they
 * step off to strike by hand (Lost City 377's engine: under a target one is out of approach range, and walks to it). A man of level 2,
 * who fights nobody before he is struck, stands where the player does.
 */

const SHORTBOW = 841;
const BRONZE_ARROW = 882;
const AIR_RUNE = 556;
const MIND_RUNE = 558;
const SPELLBOOK = 192;
const WIND_STRIKE = 0;
const HERE = { x: 3222, y: 3218 };

type Attack = (player: PlayerChannel, ref: string) => Promise<unknown>;

const attackFromUnder = async (seed: number, prepare: (player: PlayerChannel) => Promise<unknown>, attack: Attack) => {
    const scene = await Scene.create({ seed });
    try {
        scene.placePlayer({
            at: HERE,
            skills: { ranged: 40, magic: 40, hitpoints: 40 },
            equipment: { quiver: { itemId: BRONZE_ARROW, amount: 100 } },
            inventory: [SHORTBOW, { itemId: AIR_RUNE, amount: 100 }, { itemId: MIND_RUNE, amount: 100 }],
            settings: { autoRetaliateEnabled: false },
        });
        const man: Npc = await scene.spawnNpc('rs:man', HERE);
        const { player, time } = await scene.begin();
        await time.advance(2);
        await prepare(player);
        await time.advance(2);
        const me = scene.world.findPlayer(scene.username)!;
        const stoodOnHim = me.position.equals(man.position);

        const { ref } = (await player.look(4)).entities.find(({ type, index }) => type === 'npc' && index === man.worldIndex)!;
        await attack(player, ref);
        const seen: Observation[] = [];
        for (let tick = 0; tick < 12 && !seen.some(({ type }) => type === 'npc.hit'); tick++) {
            seen.push(...(await time.advance(1)).observations);
        }
        return {
            stoodOnHim,
            told: seen.filter(({ type }) => type === 'message.ReceiveChatboxMessage').map(({ message }) => message),
            stepsAway: Math.abs(me.position.x - HERE.x) + Math.abs(me.position.y - HERE.y),
            manStayed: man.position.x === HERE.x && man.position.y === HERE.y,
        };
    } finally {
        await scene.destroy();
    }
};

describe('shooting at somebody from their own tile', () => {
    it('steps off to a tile beside them and casts', async () => {
        const seen = await attackFromUnder(
            91,
            player => player.openTab(6),
            async (player, ref) => {
                await player.click(`widget:${(SPELLBOOK << 16) | WIND_STRIKE}`);
                await player.click(ref, 'Cast');
            },
        );
        expect(seen).toEqual({ stoodOnHim: true, told: [], stepsAway: 1, manStayed: true });
    }, 120_000);

    it('steps off to a tile beside them and shoots', async () => {
        const seen = await attackFromUnder(
            92,
            async player => {
                await player.openTab(3);
                await player.click((await player.look(0)).inventory.find(({ id }) => id === SHORTBOW)!.ref, 'Wield');
            },
            (player, ref) => player.click(ref, 'Attack'),
        );
        expect(seen).toEqual({ stoodOnHim: true, told: [], stepsAway: 1, manStayed: true });
    }, 120_000);
});
