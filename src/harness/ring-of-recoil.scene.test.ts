import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { RECOIL_CHARGES, recoilDamage } from '@plugins/combat/ring-of-recoil.plugin';
import type { Observation } from './clock';
import { Scene } from './scene';

/**
 * The ring of recoil through the client: a black knight striking a wearer who does not fight back takes a tenth of
 * each blow and one more back, and nothing else, and the ring shatters when its charges run out.
 */
const PLAYER = { x: 3222, y: 3218 };
const RING_OF_RECOIL = 2550;

const messages = (observations: Observation[]): string[] =>
    observations
        .filter(observation => observation.type === 'message.ReceiveChatboxMessage')
        .map(observation => String(observation.message));

describe('a black knight striking a wearer of the ring of recoil', () => {
    let scene: Scene;
    let knight: Npc;
    let seen: Observation[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 181 });
        scene.placePlayer({
            at: PLAYER,
            skills: { hitpoints: 99, defence: 1 },
            equipment: { ring: RING_OF_RECOIL },
            settings: { autoRetaliateEnabled: false },
        });
        const { time } = await scene.begin();
        // Spawned once the scene is watching: it strikes the tick it finds the player, and the scene must see that
        // blow as well as its recoil
        knight = await scene.world.spawnNpc('rs:black_knight_aggressive', new Position(PLAYER.x + 1, PLAYER.y, 0), 'WEST', 0, null, {
            respawn: false,
        });
        seen = (await time.advance(30)).observations;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("returns a tenth of each blow and one more, the knight's only wounds", () => {
        const struck = seen.filter(observation => observation.type === 'self.hit' && Number(observation.damage) > 0);
        expect(struck.length).toBeGreaterThan(0);
        const recoiled = seen.filter(observation => observation.type === 'npc.hit' && observation.index === knight.worldIndex);
        expect(recoiled.map(observation => Number(observation.damage)).sort()).toEqual(
            struck.map(observation => recoilDamage(Number(observation.damage))).sort(),
        );
    });
});

describe('the last charge of a ring of recoil', () => {
    let scene: Scene;
    let seen: Observation[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 182 });
        scene.placePlayer({
            at: PLAYER,
            skills: { hitpoints: 99, defence: 1 },
            equipment: { ring: RING_OF_RECOIL },
            settings: { autoRetaliateEnabled: false },
        });
        await scene.spawnNpc('rs:black_knight_aggressive', { x: PLAYER.x + 1, y: PLAYER.y }, 'WEST', { respawn: false });
        const { time } = await scene.begin();
        activeWorld.findPlayer('harness')!.savedMetadata.ringOfRecoil = RECOIL_CHARGES - 1;
        seen = (
            await time.until({
                observation: 'message.ReceiveChatboxMessage',
                where: { message: 'Your Ring of Recoil has shattered.' },
                maxTicks: 40,
            })
        ).observations;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('shatters the ring, in the game words', () => {
        expect(messages(seen)).toContain('Your Ring of Recoil has shattered.');
        expect(scene.truth().player.equipment.ring).toBeUndefined();
    });
});
