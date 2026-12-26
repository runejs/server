import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { setHitpoints } from '@plugins/combat/core/combat-state';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/** What some shout as they fight, each where it stands: over its head, in the client. */
describe('what they shout as they fight', () => {
    const TROLL = { npc: 'rs:thrower_troll', at: { x: 2854, y: 3600 }, from: { x: 2854, y: 3595 }, says: 'Urg!' };
    const SALARIN = {
        npc: 'rs:salarin_the_twisted',
        at: { x: 2613, y: 9523 },
        from: { x: 2612, y: 9523 },
        says: 'Your pitiful attacks cannot hurt me!',
    };
    const GUARD = { npc: 'rs:guard_bandit', at: { x: 3036, y: 3672 }, from: { x: 3035, y: 3672 }, says: 'You shall not pass!' };
    /** One in 35 a tick for the troll, one harmless blow in six for Salarin: ten times as long as either should need. */
    const PATIENCE = 350;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;

    const facing = async ({ npc, at, from }: typeof TROLL): Promise<Npc> => {
        self().teleport(new Position(from.x, from.y, 0));
        await time.advance(3);
        const foe = await scene.world.spawnNpc(npc, new Position(at.x, at.y, 0), 'SOUTH', 0, null, { respawn: false });
        await time.advance(2);
        return foe;
    };
    const fights = async (foe: Npc): Promise<void> => {
        const seen = (await player.look(8)).entities.find(({ type, index }) => type === 'npc' && index === foe.worldIndex)!;
        await player.click(seen.ref, 'Attack');
    };
    /** How long it takes until this one says its line, or null: every tick as the client has it. */
    const shouts = async (foe: Npc, line: string, most: number): Promise<number | null> => {
        for (let tick = 1; tick <= most; tick++) {
            setHitpoints(self(), 99);
            const { observations } = await time.advance(1);
            const heard = (observations as Observation[]).filter(({ type, index }) => type === 'npc.chat' && index === foe.worldIndex);
            if (heard.length > 0) {
                expect(heard.map(({ text }) => text)).toEqual([line]);
                await time.advance(2);
                return tick;
            }
        }
        return null;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 205 });
        scene.placePlayer({
            at: TROLL.from,
            skills: { attack: 1, strength: 1, defence: 99, hitpoints: 99 },
            settings: { autoRetaliateEnabled: false },
        });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('a troll grumbles while it has somebody to throw at', async () => {
        const troll = await facing(TROLL);
        expect(await shouts(troll, TROLL.says, PATIENCE)).not.toBeNull();
        troll.despawn();
    }, 240_000);

    it('Salarin mocks a blow that does nothing', async () => {
        const salarin = await facing(SALARIN);
        await fights(salarin);
        expect(await shouts(salarin, SALARIN.says, PATIENCE)).not.toBeNull();
        salarin.despawn();
    }, 240_000);

    it('a guard of the Bandit Camp says it with the first blow, and once', async () => {
        const guard = await facing(GUARD);
        await fights(guard);
        expect(await shouts(guard, GUARD.says, 20)).not.toBeNull();
        expect(await shouts(guard, GUARD.says, 30)).toBeNull();
    }, 240_000);
});
