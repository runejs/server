import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Talking to an NPC opens the dialogue the tick the player reaches them. 2004scape's engine uses scenery no sooner
 * than the tick after the player's last step, but a moving entity (an NPC, a player) the tick they arrive
 * (Player.tryInteract), and live OSRS agrees: dialogue on the arrival cycle in 179 of 187 recordings
 * (rune-js-research, ARRIVE-TIMING.md). Hans stands still here, four tiles from the player.
 */
describe('talking to an NPC after walking up', () => {
    const HANS = { x: 3222, y: 3218 };
    const BESIDE = { x: 3222, y: 3217 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    let ticksShownBeside = -1;
    let ticksToDialogue = -1;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 40 });
        await scene.spawnNpc('rs:hans', HANS);
        scene.placePlayer({ at: { x: 3222, y: 3214 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);

        const hans = (await player.look(8)).entities.find(
            e => e.type === 'npc' && e.name === 'Hans' && e.at.x === HANS.x && e.at.y === HANS.y,
        );
        await player.click(hans!.ref, 'Talk-to');
        let shown = 0;
        for (let tick = 1; tick <= 10; tick++) {
            await time.advance(1);
            const look = await player.look(0);
            if (look.interfaces.chatbox !== null || look.interfaces.dialogue !== null) {
                ticksShownBeside = shown;
                ticksToDialogue = tick;
                break;
            }
            if (look.self.position.x === BESIDE.x && look.self.position.y === BESIDE.y) {
                shown++;
            }
        }
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('opens the dialogue the tick the player arrives, never showing them waiting beside him', () => {
        expect(ticksToDialogue).toBeGreaterThan(0);
        expect(ticksShownBeside).toBe(0);
    });
});
