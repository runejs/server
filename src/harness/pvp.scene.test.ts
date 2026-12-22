import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Player versus player: only in the Wilderness, only within the level's reach, with the skull on whoever
 * strikes first unprovoked, and the loser's belongings for the winner.
 */
const named = (name: string) => (entity: { type: string; name: string | null }) =>
    entity.type === 'player' && entity.name?.toLowerCase() === name;

describe('two players outside the Wilderness', () => {
    const SEED = 43;
    const FIRST = { x: 3222, y: 3218 };
    const SECOND = { x: 3223, y: 3218 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({ at: FIRST });
        scene.placeSecondPlayer({ at: SECOND });
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has Follow and Trade with on the other player, and no Attack', async () => {
        const other = (await player.look(3)).entities.find(named(scene.secondUsername));
        const menu = await player.menuFor(other!.ref);
        expect(menu.options.filter(option => ['Attack', 'Follow', 'Trade with'].includes(option))).toEqual(['Follow', 'Trade with']);
    });
});

describe('a fight in the Wilderness', () => {
    const SEED = 44;
    // Level two, north of Edgeville
    const FIRST = { x: 3090, y: 3530 };
    const SECOND = { x: 3092, y: 3530 };
    const SKILLS = { attack: 60, strength: 60, hitpoints: 40 };
    const RESPAWN = { x: 3222, y: 3218, level: 0 };
    const DEATH = 836;
    const RUNE_SCIMITAR = 1333;
    const BRONZE_SWORD = 1277;
    const BRONZE_DAGGER = 1205;

    let scene: Scene;
    let player: PlayerChannel;
    let second: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({ at: FIRST, skills: SKILLS, equipment: { main_hand: RUNE_SCIMITAR } });
        scene.placeSecondPlayer({ at: SECOND, skills: SKILLS, inventory: [BRONZE_SWORD, BRONZE_DAGGER] });
        const begun = await scene.begin();
        player = begun.player;
        second = begun.second!;
        time = begun.time;
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('stands at wilderness level two with Attack as the left click on an equal', async () => {
        expect(scene.truth().player.combat.wildernessLevel).toBe(2);
        const other = (await player.look(3)).entities.find(named(scene.secondUsername));
        const menu = await player.menuFor(other!.ref);
        expect(menu.menu[0].option).toBe('Attack');
        expect(menu.menu[0].target).toContain('(level-');
    });

    it('strikes, is skulled for it, and is struck back without a skull', async () => {
        const other = (await player.look(3)).entities.find(named(scene.secondUsername));
        await player.click(other!.ref, 'Attack');
        const struck = await time.until({ observation: 'player.hit', maxTicks: 12 });
        expect(struck.observations.some(observation => observation.type === 'player.hit')).toBe(true);

        expect(scene.truth().player.combat.skulled).toBe(true);
        expect(scene.truth().player.combat.target).toBe(scene.secondUsername);
        const retaliated = await time.until({ observation: 'self.hit', maxTicks: 12 });
        expect(retaliated.observations.some(observation => observation.type === 'self.hit')).toBe(true);
        expect(scene.truthOf(scene.secondUsername).player.combat.skulled).toBe(false);
        expect(scene.truthOf(scene.secondUsername).player.combat.target).toBe(scene.username);
    });

    it('sends the loser to Lumbridge and leaves the drop to the winner', async () => {
        let died = false;
        for (let i = 0; i < 40 && !died; i++) {
            const both = await time.advanceAll(5);
            died = both[1].some(observation => observation.type === 'self.animation' && observation.id === DEATH);
        }
        expect(died).toBe(true);
        await time.advance(8);

        expect(scene.truthOf(scene.secondUsername).player.position).toEqual(RESPAWN);
        const loser = (await second.look(1)).chat;
        expect(loser.some(line => line.text === 'Oh dear, you are dead!')).toBe(true);
        const winner = (await player.look(3)).chat;
        expect(winner.some(line => /harness2/i.test(line.text))).toBe(true);
        const ground = (await player.look(3)).groundItems;
        expect(ground.length).toBeGreaterThan(0);
        expect(scene.truth().player.combat.target).toBeNull();
    });

    it('leaves neither with Attack on the other once they meet in Lumbridge', async () => {
        scene.world.findPlayer(scene.username)!.teleport(new Position(RESPAWN.x + 1, RESPAWN.y, RESPAWN.level));
        await time.advance(3);
        for (const [channel, otherName] of [
            [player, scene.secondUsername],
            [second, scene.username],
        ] as const) {
            const other = (await channel.look(5)).entities.find(named(otherName));
            const { options } = await channel.menuFor(other!.ref);
            expect(options).toContain('Follow');
            expect(options).not.toContain('Attack');
        }
    });
});
