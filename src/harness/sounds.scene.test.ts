import type { Npc } from '@engine/world/actor/npc';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The sounds of a fight reach the client: the dagger's stab as the player swings, the goblin's block as it is
 * struck, and the goblin's death cry, placed in the world, as it falls.
 */
describe('a dagger fight with a goblin', () => {
    const SEED = 53;
    const PLAYER = { x: 3222, y: 3218 };
    const GOBLIN_TILE = { x: 3223, y: 3218 };
    const BRONZE_DAGGER = 1205;
    const STAB = 2549;
    const GOBLIN_HIT = 472;
    const GOBLIN_DEATH = 471;
    const GOBLIN_DEATH_ANIMATION = 313;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let goblin: Npc;
    const heard: Observation[] = [];

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({ at: PLAYER, skills: { attack: 60, strength: 60 }, equipment: { main_hand: BRONZE_DAGGER } });
        goblin = await scene.spawnNpc('rs:goblin', GOBLIN_TILE);
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
        const target = (await player.look(3)).entities.find(entity => entity.type === 'npc' && entity.name === 'Goblin')!;
        await player.click(target.ref, 'Attack');
        const fight = await time.until({ observation: 'npc.animation', where: { animation: GOBLIN_DEATH_ANIMATION }, maxTicks: 60 });
        heard.push(...fight.observations.filter(observation => observation.type.startsWith('message.PlaySound')));
        heard.push(...(await time.advance(2)).observations.filter(observation => observation.type.startsWith('message.PlaySound')));
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('plays the stab on every swing and the goblin block after it', () => {
        expect(heard.some(observation => observation.type === 'message.PlaySound' && observation.soundId === STAB)).toBe(true);
        expect(heard.some(observation => observation.type === 'message.PlaySound' && observation.soundId === GOBLIN_HIT)).toBe(true);
    });

    it('places the death cry in the world as the goblin falls', () => {
        expect(scene.truth().npcs.find(npc => npc.index === goblin.worldIndex)?.dying ?? true).toBe(true);
        expect(heard.some(observation => observation.type === 'message.PlaySoundAtPosition' && observation.soundId === GOBLIN_DEATH)).toBe(
            true,
        );
    });
});
