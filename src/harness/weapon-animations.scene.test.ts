import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * A player's attack and block animations, as 2004scape and live captures of OSRS have them: a dagger stabs with the
 * sword stab (386, not 400), and a player blocks with their shield (1156) or defender (4177) when the off hand holds
 * one, and with the weapon's own block (388 for a dagger) otherwise. An aggressive black knight keeps hitting the player
 * while the off hand changes.
 */
const PLAYER = { x: 3222, y: 3218 };
const KNIGHT = { x: 3223, y: 3218 };
const BRONZE_DAGGER = 1205;
const BRONZE_KITESHIELD = 1189;
const RUNE_DEFENDER = 8850;
const WATCH_TICKS = 24;

const animationsOf = (observations: Observation[]): number[] =>
    observations.filter(observation => observation.type === 'self.animation').map(observation => Number(observation.id));

describe("a player's attack and block animations", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const seen: Record<string, number[]> = {};

    const me = () => scene.world.findPlayer(scene.username)!;
    const holdInOffHand = async (itemId: number | null) => {
        me().equipment.set(5, itemId === null ? null : { itemId, amount: 1 });
        me().equipmentChanged();
        await time.advance(1);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 81 });
        scene.placePlayer({
            at: PLAYER,
            // Too weak to kill the knight before every block is seen
            skills: { attack: 1, strength: 1, defence: 1, hitpoints: 99 },
            equipment: { main_hand: BRONZE_DAGGER },
        });
        await scene.spawnNpc('rs:black_knight_aggressive', KNIGHT, 'WEST', { respawn: false });
        ({ player, time } = await scene.begin());
        const knight = (await player.look(3)).entities.find(entity => entity.type === 'npc' && entity.name === 'Black Knight')!;
        await player.click(knight.ref, 'Attack');
        seen.dagger = animationsOf((await time.advance(WATCH_TICKS)).observations);
        await holdInOffHand(BRONZE_KITESHIELD);
        seen.shield = animationsOf((await time.advance(WATCH_TICKS)).observations);
        await holdInOffHand(RUNE_DEFENDER);
        seen.defender = animationsOf((await time.advance(WATCH_TICKS)).observations);
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('stabs with a dagger as a sword stabs', () => {
        expect(seen.dagger).toContain(386);
        expect(seen.dagger).not.toContain(400);
    });

    it("blocks with the dagger's own block when the off hand is empty", () => {
        expect(seen.dagger).toContain(388);
    });

    it('blocks with the shield when holding one', () => {
        expect(seen.shield).toContain(1156);
        expect(seen.shield).not.toContain(388);
    });

    it('parries with a defender', () => {
        expect(seen.defender).toContain(4177);
        expect(seen.defender).not.toContain(1156);
    });
});

/**
 * A plain staff fights with the staff's own pummel and block (414, 415), as 2004scape has it, not the elemental
 * staves' (419, 420), whose preset it shares.
 */
describe('a plain staff in a fight', () => {
    const STAFF = 1379;
    let scene: Scene;
    let seen: number[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 82 });
        scene.placePlayer({ at: PLAYER, skills: { attack: 1, strength: 1, defence: 1, hitpoints: 99 }, equipment: { main_hand: STAFF } });
        await scene.spawnNpc('rs:black_knight_aggressive', KNIGHT, 'WEST', { respawn: false });
        const { player, time } = await scene.begin();
        const knight = (await player.look(3)).entities.find(entity => entity.type === 'npc' && entity.name === 'Black Knight')!;
        await player.click(knight.ref, 'Attack');
        seen = animationsOf((await time.advance(WATCH_TICKS)).observations);
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("pummels and blocks with the staff's own animations", () => {
        expect(seen).toEqual(expect.arrayContaining([414, 415]));
        expect(seen).not.toContain(419);
        expect(seen).not.toContain(420);
    });
});
