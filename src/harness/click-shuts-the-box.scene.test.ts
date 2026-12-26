import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import itemSwap from '@engine/net/inbound-packets/item-swap.packet';
import { Position } from '@engine/world/position';
import { TREES } from '@plugins/skills/woodcutting/woodcutting.constants';
import { ByteBuffer } from '@runejs/common';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * A level-up box stands over the chat, and the player goes on with something else: the click shuts it, as every click that begins something
 * does in Lost City's engine. Else the client writes the next line over the box ("You attempt to light the logs. Click to continue"), and
 * over whatever menu opens after it.
 */
describe('a click with a level-up box open', () => {
    const TREE = 1276;
    const AT = { x: 3222, y: 3218 };
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const box = async () => (await player.look(0)).interfaces.dialogue;
    let level = 1;

    /** One more level of woodcutting, and its box on the client. */
    const levelUp = async (): Promise<void> => {
        level++;
        const { skills } = self();
        skills.addExp('woodcutting', skills.getExpForLevel(level) - skills.woodcutting.exp);
        for (let tick = 0; tick < 5 && (await box()) === null; tick++) {
            await time.advance(1);
        }
        expect(await box()).not.toBeNull();
    };
    /** Until the line is told: what stands over the chat then. */
    const boxWhenTold = async (line: string): Promise<number | null> => {
        for (let tick = 0; tick < 8; tick++) {
            const { observations } = await time.advance(1);
            if (observations.some(seen => seen.type === 'message.ReceiveChatboxMessage' && seen.message === line)) {
                return box();
            }
        }
        throw new Error(`"${line}" was never told`);
    };

    beforeAll(async () => {
        // It stands after the first log too
        jest.replaceProperty(TREES.find(({ name }) => name === 'Tree')!, 'fallChance', 0);
        scene = await Scene.create({ seed: 177 });
        scene.spawnObject({ id: TREE, at: { x: AT.x, y: AT.y + 3 } });
        scene.placePlayer({ at: AT });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        await player.openTab(3);
    }, 240_000);
    afterAll(() => {
        jest.restoreAllMocks();
        return scene.destroy();
    });
    beforeEach(async () => {
        self().interfaceState.closeAllSlots();
        self().inventory.clear();
        await time.advance(2);
    });

    it('is shut by an item used on another', async () => {
        self().giveItem(gameId('rs:tinderbox'));
        self().giveItem(gameId('rs:logs'));
        await levelUp();
        await player.click(`item:${self().inventory.findIndex(gameId('rs:tinderbox'))}`, 'Use');
        const logs = `item:${self().inventory.findIndex(gameId('rs:logs'))}`;
        await player.click(logs, (await player.menuFor(logs)).menu.find(({ option }) => option.startsWith('Use'))!.option);
        expect(await boxWhenTold('You attempt to light the logs.')).toBeNull();
        await time.advance(12);
    });

    it('is shut by the tree one already stands at', async () => {
        self().giveItem(gameId('rs:bronze_axe'));
        const tree = (await player.look(12)).entities.find(({ type, id }) => type === 'object' && id === TREE)!;
        // Beside it, by walking there once
        await clickInView(player, time, tree.ref, 'Chop down');
        await time.advance(10);
        await player.walkTo(self().position.x, self().position.y);
        await time.advance(2);
        await levelUp();
        const next = (await player.look(12)).entities.find(({ type, id }) => type === 'object' && id === TREE)!;
        await clickInView(player, time, next.ref, 'Chop down');
        expect(await boxWhenTold('You swing your axe at the tree.')).toBeNull();
    });

    it('is shut by a step', async () => {
        await levelUp();
        await player.walkTo(self().position.x + 2, self().position.y);
        await time.advance(2);
        expect(await box()).toBeNull();
    });

    it('is left alone by an item moved in the pack, which begins nothing', async () => {
        self().giveItem(gameId('rs:logs'));
        await levelUp();
        const open = await box();
        // As the client tells of a drag from the first slot to the sixth
        const { widgetId, containerId } = widgets.inventory;
        const buffer = new ByteBuffer(9);
        buffer.put(0);
        buffer.put(0, 'short');
        buffer.put(5, 'short', 'le');
        buffer.put(containerId, 'short');
        buffer.put(widgetId, 'short');
        buffer.readerIndex = 0;
        itemSwap.handler(self(), { packetId: itemSwap.opcode, packetSize: itemSwap.size, buffer });
        await time.advance(1);
        expect(self().inventory.items[5]?.itemId).toBe(gameId('rs:logs'));
        expect(await box()).toBe(open);
    });

    it('comes up again for the next level, with nothing left of the one before', async () => {
        self().teleport(new Position(AT.x, AT.y, 0));
        await levelUp();
        expect(await box()).toBe(177);
    });
});
