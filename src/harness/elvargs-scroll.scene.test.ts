import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { rememberAttack } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Elvarg slain with the skeletons outside her gate, where her slayer is put: the scroll is seen, and it is one of their blows that shuts
 * it, the level-up there in the same moment. So on three films: zmYEl97Smxs (21 July 2006, 3:44.8 to 3:45.4), FZZRg4PFBj8 (16 September
 * 2006, 0:44.9 to 0:46.0) and VPxaojkZOF4 (5 December 2006, 5:31).
 */
describe("Elvarg's slayer among the skeletons", () => {
    const SCROLL = 277;
    const IN_THE_LAIR = { x: 2851, y: 9637 };
    const OUTSIDE = '2846,9636';
    /** Lost City 377's stage for one who has sailed to Crandor. */
    const SAILED = 9;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const server = () => scene.world.findPlayer(scene.username)!;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 28, leaveOutNpcSpawns: [] });
        scene.placePlayer({
            at: IN_THE_LAIR,
            // The reward is a level or more to them
            skills: { attack: 50, strength: 50, defence: 50, hitpoints: 90 },
            equipment: { off_hand: gameId('rs:anti_dragon_shield') },
            quests: { 'rs:dragon_slayer': SAILED },
        });
        ({ player, time } = await scene.begin());
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('sees the scroll until the first blow', async () => {
        const elvarg = scene.world.findNpcsByKey('rs:elvarg').find(npc => npc.exists)!;
        const [skeleton] = scene.world
            .findNpcsByKey('rs:skeleton:93')
            .sort((one, other) => one.position.distanceBetween(elvarg.position) - other.position.distanceBetween(elvarg.position));
        // As by a swing that lands for all she has left
        const { level: damage } = elvarg.skills.hitpoints;
        rememberAttack(elvarg, server(), damage);
        dealDamage(elvarg, { damage, source: server() });

        const seen: { screen: number | null; box: string; at: string; struck: boolean }[] = [];
        const isOpen = () => seen.at(-1)?.screen === SCROLL;
        const isShut = () => !isOpen() && seen.some(({ screen }) => screen === SCROLL);
        for (let tick = 0; tick < 60 && !isShut(); tick++) {
            const wasOpen = isOpen();
            const { observations } = await time.advance(1);
            const { interfaces, widgets } = await player.interfaces();
            seen.push({
                screen: interfaces.screen,
                box: [...(widgets.dialogue ?? []), ...(widgets.chatbox ?? [])].map(({ text }) => text ?? '').join(' '),
                at: `${server().position.x},${server().position.y}`,
                struck: observations.some(({ type }) => type === 'self.hit'),
            });
            if (isOpen() && !wasOpen) {
                // They stroll, and look no further than a few tiles: one of them is right by the gate as he comes out
                skeleton.teleport(new Position(2845, 9636, 0));
            }
        }
        const opened = seen.findIndex(({ screen }) => screen === SCROLL);
        expect(opened).toBeGreaterThan(-1);
        expect(seen[opened].at).toBe(OUTSIDE);
        const shut = seen.findIndex(({ screen }, tick) => tick > opened && screen !== SCROLL);
        expect(seen[shut]).toMatchObject({ screen: null, struck: true });
        expect(seen[shut].box).toMatch(/advanced a (strength|defence) level/);
    }, 120_000);
});
