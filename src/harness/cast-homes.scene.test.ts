import { readFileSync } from 'fs';
import { Scene } from './scene';

/**
 * A cast member with a home in its quest's world.json stands there from the moment the world starts, before anyone
 * has logged in. Homes were once applied at the first login only, so after a restart the keeper saw Sir Bedivere back
 * among the bookcases, and setting his home again did nothing until a player arrived.
 */
describe('cast homes after a restart', () => {
    const world = JSON.parse(readFileSync('data/quests/dynamic/the_unholy_grail/world.json', 'utf8'));
    const home = (role: string) => world.homes.find((candidate: { role: string }) => candidate.role === role);

    let scene: Scene;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 3 });
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('puts Sir Bedivere at his chapel home with nobody logged in', () => {
        const { at, radius } = home('bedivere');
        const bedivere = scene.world.npcList.find(npc => npc?.key === 'rs:sir_bedivere')!;
        expect(scene.world.playerList.filter(Boolean)).toHaveLength(0);
        expect({ x: bedivere.initialPosition.x, y: bedivere.initialPosition.y, level: bedivere.initialPosition.level }).toEqual(at);
        expect(bedivere.movementRadius).toBe(radius);
        expect(bedivere.position.level).toBe(at.level);
        expect(Math.abs(bedivere.position.x - at.x)).toBeLessThanOrEqual(radius);
        expect(Math.abs(bedivere.position.y - at.y)).toBeLessThanOrEqual(radius);
    });

    it("claims him for the quest, so that no rule of the game's own walks him back to his first spawn", () => {
        const bedivere = scene.world.npcList.find(npc => npc?.key === 'rs:sir_bedivere')!;
        expect(bedivere.scripted).toBe(true);
    });
});
