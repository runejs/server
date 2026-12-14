import { findNpc } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * An NPC that fights more than one way, from `combat.attacks`: a dark wizard given a punch beside its Fire Strike
 * casts at a player who keeps away and punches one who comes close. The player is weak enough to be hunted. The
 * punch is added to this scene's own world (each scene file has its own process), not to the data: no 2006 NPC in
 * the configs fights two ways yet.
 */
const PLAYER = { x: 3222, y: 3218 };
const WIZARD = { x: PLAYER.x + 4, y: PLAYER.y };
const CAST = 711;
const PUNCH = 422;

describe('a dark wizard that also punches', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let wizard: Npc;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 141 });
        const combat = findNpc('rs:dark_wizard')?.combat;
        combat?.attacks.push({ type: 'melee', attackType: 'crush', attackRange: 1, animation: PUNCH, weight: 1000 });
        scene.placePlayer({ at: PLAYER, skills: { hitpoints: 20, defence: 1 }, settings: { autoRetaliateEnabled: false } });
        wizard = await scene.spawnNpc('rs:dark_wizard', WIZARD, 'WEST', { respawn: false });
        ({ player, time } = await scene.begin());
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('casts at a player who keeps away', async () => {
        const fight = await time.until({ observation: 'npc.animation', where: { animation: CAST }, maxTicks: 20 });
        expect(fight.observations.some(observation => observation.type === 'npc.animation' && observation.animation === CAST)).toBe(true);
        expect(scene.truth().npcs.find(npc => npc.index === wizard.worldIndex)?.position.x).toBe(WIZARD.x);
    });

    it('punches a player who comes close', async () => {
        await player.walkTo(WIZARD.x - 1, WIZARD.y);
        const fight = await time.until({ observation: 'npc.animation', where: { animation: PUNCH }, maxTicks: 20 });
        expect(fight.observations.some(observation => observation.type === 'npc.animation' && observation.animation === PUNCH)).toBe(true);
    });
});
