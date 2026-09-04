import { itemIds } from '@engine/world/config/item-ids';
import { objectIds } from '@engine/world/config/object-ids';
import { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Observation } from './time';

/**
 * Phase 3 of the harness design, end to end: the agent spawns a scene, looks, reads a menu, clicks an option,
 * advances a known number of ticks and asserts the outcome — as a player, then verifies as an author.
 */
describe('chopping a tree through the client', () => {
    const SEED = 1337;
    const PLAYER_AT = { x: 3222, y: 3218 };
    const TREE_AT = { x: 3222, y: 3220 };
    const TREE = objectIds.tree.normal[0].default;
    const LOG_BUDGET_TICKS = 40;

    describe('with a bronze axe, next to a tree', () => {
        let scene: Scene;
        let player: PlayerChannel;
        let tree: ReturnType<typeof PlayerChannel.find>;
        let menu: Awaited<ReturnType<PlayerChannel['menuFor']>>;
        let click: Awaited<ReturnType<PlayerChannel['click']>>;
        let outcome: Awaited<ReturnType<Awaited<ReturnType<Scene['begin']>>['time']['until']>>;
        let seen: Awaited<ReturnType<PlayerChannel['look']>>;
        let truth: ReturnType<Scene['truth']>;

        beforeAll(async () => {
            scene = await Scene.create({ seed: SEED });
            scene.spawnObject({ id: TREE, at: TREE_AT });
            scene.placePlayer({ at: PLAYER_AT, skills: { woodcutting: 40 }, inventory: [itemIds.axes.bronze] });
            const begun = await scene.begin();
            player = begun.player;

            const look = await player.look();
            tree = PlayerChannel.find(look, 'Tree');
            menu = await player.menuFor(tree!.ref);
            click = await player.click(tree!.ref, 'Chop down');
            outcome = await begun.time.until({ observation: 'inventory.gained', where: { name: 'Logs' }, maxTicks: LOG_BUDGET_TICKS });
            seen = await player.look();
            truth = scene.truth();
        });

        afterAll(async () => {
            await scene.destroy();
        });

        describe('looking', () => {
            it('shows the tree where the Director spawned it', () => {
                expect(tree?.at).toEqual(TREE_AT);
            });

            it('shows the tree offering Chop down', () => {
                expect(tree?.options).toContain('Chop down');
            });
        });

        describe('the menu the client builds for the tree', () => {
            it('offers Chop down and Examine', () => {
                expect(menu.options).toEqual(['Chop down', 'Examine']);
            });
        });

        describe('clicking Chop down', () => {
            it('chose the Chop down row', () => {
                expect(click.clicked.option).toBe('Chop down');
            });
        });

        describe('waiting for logs', () => {
            it('gets logs within the budget', () => {
                expect(outcome.matched).toBe(true);
            });

            it('gets them on a known tick', () => {
                expect(outcome.ticksElapsed).toBe(7);
            });

            it('was told about the swing in the chatbox', () => {
                expect(
                    outcome.observations.some(
                        o => o.type === 'message.ReceiveChatboxMessage' && o.message === 'You swing your axe at the tree.',
                    ),
                ).toBe(true);
            });
        });

        describe('afterwards, as the player sees it', () => {
            it('has logs in the inventory', () => {
                expect(seen.inventory.map(item => item.name)).toContain('Logs');
            });
        });

        describe('afterwards, as the server knows it', () => {
            it('really has logs in the inventory', () => {
                expect(truth.player.inventory.map(item => item.itemId)).toContain(itemIds.logs.normal);
            });

            it('really gained woodcutting experience', () => {
                expect(truth.player.skills.woodcutting.exp).toBeGreaterThan(0);
            });
        });
    });

    describe('walking away two ticks into the chop', () => {
        const AWAY = { x: 3222, y: 3215 };
        let scene: Scene;
        let observations: Observation[] = [];
        let truth: ReturnType<Scene['truth']>;
        let seen: Awaited<ReturnType<PlayerChannel['look']>>;

        beforeAll(async () => {
            scene = await Scene.create({ seed: SEED });
            scene.spawnObject({ id: TREE, at: TREE_AT });
            scene.placePlayer({ at: PLAYER_AT, skills: { woodcutting: 40 }, inventory: [itemIds.axes.bronze] });
            const { player, time } = await scene.begin();
            const tree = PlayerChannel.find(await player.look(), 'Tree');
            await player.click(tree!.ref, 'Chop down');
            await time.advance(2);
            await player.clickTile(AWAY.x, AWAY.y);
            observations = (await time.advance(10)).observations;
            seen = await player.look();
            truth = scene.truth();
        });

        afterAll(async () => {
            await scene.destroy();
        });

        it('ends up on the tile it walked to', () => {
            expect(seen.self.position).toEqual(AWAY);
        });

        it('never sees logs arrive', () => {
            expect(observations.filter(o => o.type === 'inventory.gained')).toEqual([]);
        });

        it('really has no logs', () => {
            expect(truth.player.inventory.map(item => item.itemId)).toEqual([itemIds.axes.bronze]);
        });
    });

    describe('without an axe', () => {
        let scene: Scene;
        let refusal: Error | null = null;
        let chat: string[] = [];

        beforeAll(async () => {
            scene = await Scene.create({ seed: SEED });
            scene.spawnObject({ id: TREE, at: TREE_AT });
            scene.placePlayer({ at: PLAYER_AT });
            const { player, time } = await scene.begin();
            const tree = PlayerChannel.find(await player.look(), 'Tree');
            try {
                await player.click(tree!.ref, 'Chop');
            } catch (error) {
                refusal = error as Error;
            }
            await player.click(tree!.ref, 'Chop down');
            const result = await time.advance(3);
            chat = result.observations.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String(o.message));
        });

        afterAll(async () => {
            await scene.destroy();
        });

        it('refuses an option the menu does not offer, naming what it did offer', () => {
            expect(refusal?.message).toContain('"Chop" not offered');
        });

        it('is told by the game that it has no axe', () => {
            expect(chat).toContain('You do not have an axe which you have the woodcutting level to use.');
        });
    });
});
