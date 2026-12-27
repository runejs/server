import { gameId } from '@engine/config/item-keys';
import { setHitpoints } from '@plugins/combat/core/combat-state';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Arrows and thrown weapons that could not be used, or flew as bronze arrows, each shot by a player at a goblin four tiles off: what the client sees over
 * the player, how they move, and that one is gone from what they wear (plans/server/review/ammunition.md).
 */
describe('ammunition that flies as itself', () => {
    const SHOOTS = 426;
    const THROWS = 929;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const me = () => scene.world.findPlayer(scene.username)!;
    const goblin = () => scene.world.npcList.find(npc => npc?.key === 'rs:goblin')!;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 5627 });
        scene.placePlayer({
            at: { x: 3222, y: 3218 },
            skills: { ranged: 70, hitpoints: 99, defence: 99 },
            settings: { autoRetaliateEnabled: false },
        });
        await scene.spawnNpc('rs:goblin', { x: 3222, y: 3222 });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it.each<[what: string, wears: string[], over: number | undefined, moves: number]>([
        ['a rune arrow (p++) from a yew bow', ['rs:yew_shortbow', 'rs:rune_arrow_p_plus_plus'], 24, SHOOTS],
        ['a lit fire arrow', ['rs:shortbow', 'rs:iron_fire_arrows_lit'], 26, SHOOTS],
        ['a rune brutal arrow from the ogre bow of level 30', ['rs:comp_ogre_bow', 'rs:rune_brutal'], 243, SHOOTS],
        ['an iron javelin (p+)', ['rs:iron_javelin_p_plus'], 207, THROWS],
        ['a steel dart (p+)', ['rs:steel_dart_p_plus'], 234, THROWS],
        ['an obsidian ring, with nothing over the thrower', ['rs:toktz_xil_ul'], undefined, 2614],
    ])(
        '%s',
        async (_, wears, over, moves) => {
            me().inventory.clear();
            for (const key of wears) {
                me().giveItem({ itemId: gameId(key), amount: key.endsWith('bow') ? 1 : 20 });
            }
            await time.advance(1);
            for (const slot of wears.keys()) {
                await player.click(`item:${slot}`, 'Wield');
                await time.advance(1);
            }
            const worn = () => me().getEquippedItem(wears.length > 1 ? 'quiver' : 'main_hand')?.amount;
            expect(worn()).toBe(20);
            const { ref } = (await player.look(8)).entities.find(({ type, name }) => type === 'npc' && name === 'Goblin')!;
            await player.click(ref, 'Attack');
            const seen: Observation[] = [];
            for (let tick = 0; tick < 8; tick++) {
                setHitpoints(goblin(), 200);
                seen.push(...((await time.advance(1)).observations as Observation[]));
            }
            expect(seen.filter(({ type, id }) => type === 'self.animation' && Number(id) === moves).length).toBeGreaterThan(0);
            const graphics = new Set(seen.filter(({ type }) => type === 'self.graphic').map(({ id }) => Number(id)));
            expect([...graphics]).toEqual(over === undefined ? [] : [over]);
            expect(worn()).toBeLessThan(20);
            // Off again, or the next is worn beside it
            me().equipment.clear();
            me().equipmentChanged();
            await time.advance(8);
        },
        120_000,
    );
});
