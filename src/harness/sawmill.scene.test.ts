import { findItem, findNpc } from '@engine/config/config-handler';
import { PLANK_TYPES } from '@plugins/npcs/varrock/sawmill.constants';
import type { Observation, Until } from './clock';
import { type Interfaces, PlayerChannel, type WidgetView } from './player';
import { Scene } from './scene';

/**
 * The Varrock sawmill through the client: the operator is clicked for "Buy-plank", the wood and the quantity are
 * chosen from the dialogue as a person would, and planks replace logs while coins leave the purse. Also checks
 * that the operator's definition in data/config is the cache NPC that really offers "Buy-plank".
 */
describe('the Varrock sawmill', () => {
    const SEED = 1337;
    const BESIDE_THE_OPERATOR = { x: 3303, y: 3492 };
    const gameId = (tag: string): number => findItem(tag)!.gameId;
    const ofType = (observations: Observation[], type: string): Observation[] => observations.filter(o => o.type === type);
    const messages = (observations: Observation[]): string[] =>
        observations.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String(o.message));

    /**
     * The dialogue widget showing `text`, wherever the client has drawn it.
     */
    const dialogueLine = (interfaces: Interfaces, text: string): WidgetView | undefined =>
        Object.values(interfaces.widgets)
            .flat()
            .find(widget => widget !== undefined && widget.visible && widget.text === text);

    const chooseFromDialogue = async (player: PlayerChannel, text: string): Promise<void> => {
        const line = dialogueLine(await player.interfaces(), text);
        if (!line) {
            throw new Error(`No dialogue line reads "${text}"`);
        }
        await player.click(line.ref);
    };

    describe('the operator', () => {
        let scene: Scene;

        beforeAll(async () => {
            scene = await Scene.create({ seed: SEED });
        });

        afterAll(async () => {
            await scene.destroy();
        });

        it('is the cache NPC that offers Buy-plank', () => {
            const npc = findNpc('rs:sawmill_operator');
            expect(npc.gameId).toBe(4250);
            expect(npc.options).toContain('Buy-plank');
        });

        it('cuts every plank type from a real log item into a real plank item', () => {
            for (const type of PLANK_TYPES) {
                expect(findItem(type.logs)?.name.toLowerCase()).toContain('logs');
                expect(findItem(type.plank)?.name.toLowerCase()).toContain('plank');
            }
        });
    });

    describe('buying five oak planks with logs and coins to spare', () => {
        const OAK = PLANK_TYPES.find(type => type.name === 'Oak')!;
        let scene: Scene;
        let operator: ReturnType<typeof PlayerChannel.find>;
        let cut: Until;
        let truth: ReturnType<Scene['truth']>;

        beforeAll(async () => {
            scene = await Scene.create({ seed: SEED });
            scene.placePlayer({
                at: BESIDE_THE_OPERATOR,
                inventory: [{ itemId: gameId('rs:coins'), amount: 2000 }, ...new Array(6).fill(gameId(OAK.logs))],
            });
            const { player, time } = await scene.begin();
            operator = PlayerChannel.find(await player.look(), 'Sawmill operator');
            await player.click(operator!.ref, 'Buy-plank');
            await time.advance(3);
            await chooseFromDialogue(player, `${OAK.name} (${OAK.price} coins each)`);
            await time.advance(2);
            await chooseFromDialogue(player, '5');
            cut = await time.until({ observation: 'inventory.gained', where: { id: gameId(OAK.plank) }, maxTicks: 6 });
            truth = scene.truth();
        });

        afterAll(async () => {
            await scene.destroy();
        });

        it('finds the operator offering Buy-plank', () => {
            expect(operator?.options).toContain('Buy-plank');
        });

        it('hands over five oak planks', () => {
            expect(cut.matched).toBe(true);
            expect(truth.player.inventory.filter(item => item.itemId === gameId(OAK.plank)).length).toBe(5);
        });

        it('takes five oak logs and leaves the sixth', () => {
            expect(truth.player.inventory.filter(item => item.itemId === gameId(OAK.logs)).length).toBe(1);
        });

        it('charges 250 coins a plank', () => {
            expect(truth.player.inventory.find(item => item.itemId === gameId('rs:coins'))?.amount).toBe(2000 - 5 * OAK.price);
        });

        it('says what it cut and for how much', () => {
            expect(messages(cut.observations)).toContain(`The sawmill operator cuts 5 oak planks for ${5 * OAK.price} coins.`);
        });
    });

    describe('asking for ten planks with coins for only two', () => {
        const WOOD = PLANK_TYPES.find(type => type.name === 'Wood')!;
        let scene: Scene;
        let cut: Until;
        let truth: ReturnType<Scene['truth']>;

        beforeAll(async () => {
            scene = await Scene.create({ seed: SEED });
            scene.placePlayer({
                at: BESIDE_THE_OPERATOR,
                inventory: [{ itemId: gameId('rs:coins'), amount: 2 * WOOD.price + 50 }, ...new Array(10).fill(gameId(WOOD.logs))],
            });
            const { player, time } = await scene.begin();
            const operator = PlayerChannel.find(await player.look(), 'Sawmill operator');
            await player.click(operator!.ref, 'Buy-plank');
            await time.advance(3);
            await chooseFromDialogue(player, `${WOOD.name} (${WOOD.price} coins each)`);
            await time.advance(2);
            await chooseFromDialogue(player, '10');
            cut = await time.until({ observation: 'inventory.gained', where: { id: gameId(WOOD.plank) }, maxTicks: 6 });
            truth = scene.truth();
        });

        afterAll(async () => {
            await scene.destroy();
        });

        it('cuts only what the coins stretch to', () => {
            expect(cut.matched).toBe(true);
            expect(truth.player.inventory.filter(item => item.itemId === gameId(WOOD.plank)).length).toBe(2);
            expect(truth.player.inventory.filter(item => item.itemId === gameId(WOOD.logs)).length).toBe(8);
        });

        it('leaves the change', () => {
            expect(truth.player.inventory.find(item => item.itemId === gameId('rs:coins'))?.amount).toBe(50);
        });
    });

    describe('with no logs of the kind asked for', () => {
        const TEAK = PLANK_TYPES.find(type => type.name === 'Teak')!;
        let scene: Scene;
        let outcome: Until;

        beforeAll(async () => {
            scene = await Scene.create({ seed: SEED });
            scene.placePlayer({ at: BESIDE_THE_OPERATOR, inventory: [{ itemId: gameId('rs:coins'), amount: 5000 }] });
            const { player, time } = await scene.begin();
            const operator = PlayerChannel.find(await player.look(), 'Sawmill operator');
            await player.click(operator!.ref, 'Buy-plank');
            await time.advance(3);
            await chooseFromDialogue(player, `${TEAK.name} (${TEAK.price} coins each)`);
            await time.advance(2);
            await chooseFromDialogue(player, '1');
            outcome = await time.until({ observation: 'message.ReceiveChatboxMessage', maxTicks: 6 });
        });

        afterAll(async () => {
            await scene.destroy();
        });

        it('is told there is nothing to cut', () => {
            expect(messages(outcome.observations)).toContain("You don't have any teak logs for me to cut.");
            expect(ofType(outcome.observations, 'inventory.gained')).toEqual([]);
        });
    });
});
