import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { setHitpoints } from '@plugins/combat/core/combat-state';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Fighters as the client sees and hears them: with the weapon they hold, and with a voice of their own
 * (plans/server/review/fights-ours-alone.md, 27 December 2026).
 */
describe('a fighter strikes with what it holds', () => {
    const HERE = { x: 3222, y: 3218 };
    const LONG_ENOUGH = 60;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;

    /** Clicks Attack on one of these beside the player, and gives back what the client was told of the fight: its movements and all sounds. */
    const fought = async (key: string, away: number, enough: (seen: Set<number>, heard: Set<number>) => boolean, hitpoints?: number) => {
        const foe: Npc = await scene.world.spawnNpc(key, new Position(HERE.x + away, HERE.y, 0), 'WEST', 0, null, { respawn: false });
        if (hitpoints) {
            setHitpoints(foe, hitpoints);
        }
        await time.advance(2);
        const seen = new Set<number>();
        const heard = new Set<number>();
        const { ref } = (await player.look(8)).entities.find(({ type, index }) => type === 'npc' && index === foe.worldIndex)!;
        await player.click(ref, 'Attack');
        for (let tick = 0; tick < LONG_ENOUGH && !enough(seen, heard); tick++) {
            setHitpoints(self(), 99);
            for (const { type, index, animation, soundId } of (await time.advance(1)).observations as Observation[]) {
                if (type === 'npc.animation' && index === foe.worldIndex) {
                    seen.add(Number(animation));
                } else if (type === 'message.PlaySound') {
                    heard.add(Number(soundId));
                }
            }
        }
        foe.despawn();
        await time.advance(2);
        return { seen: [...seen], heard: [...heard] };
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 437 });
        scene.placePlayer({ at: HERE, skills: { attack: 60, strength: 1, defence: 1, hitpoints: 99 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it.each<[who: string, key: string, strikes: number, blocks: number, sound: number]>([
        ['a guard of Varrock stabs with his short sword', 'rs:guard:0', 386, 388, 2549],
        ['a guard of Ardougne pounds with his mace', 'rs:guard:2', 401, 403, 2567],
        ['a guard with an axe hacks and parries with it', 'rs:guard:3230', 395, 397, 2497],
        ['a market guard strikes, he does not punch', 'rs:market_guard:2236', 401, 388, 2547],
        ['a man blocks with his forearms', 'rs:man', 422, 425, 2566],
        ['a pirate thrusts with his spear', 'rs:pirate:3188', 428, 430, 2562],
    ])(
        '%s',
        async (_, key, strikes, blocks, sound) => {
            const { seen, heard } = await fought(
                key,
                1,
                (moves, sounds) => moves.has(strikes) && moves.has(blocks) && sounds.has(sound),
                200,
            );
            expect(seen).toEqual(expect.arrayContaining([strikes, blocks]));
            expect(seen.filter(movement => ![strikes, blocks, -1, 65535].includes(movement))).toEqual([]);
            expect(heard).toContain(sound);
        },
        120_000,
    );

    it('a hellhound dies with a growl, not with a man’s cry', async () => {
        const { heard } = await fought('rs:hellhound', 1, (_, sounds) => sounds.has(485) || sounds.has(512), 1);
        expect(heard).toContain(485);
        expect(heard).not.toContain(512);
    }, 120_000);

    it('a Broodoo victim cries as a man, and its spell is heard where it lands', async () => {
        const { heard } = await fought('rs:broodoo_victim:2503', 1, (_, sounds) => sounds.has(513) && sounds.has(1266), 200);
        expect(heard).toEqual(expect.arrayContaining([513, 1266]));
    }, 120_000);
});
