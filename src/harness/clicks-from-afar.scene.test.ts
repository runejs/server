import { gameId } from '@engine/config/item-keys';
import { incomingPackets } from '@engine/net/inbound-packet-handler';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { ByteBuffer } from '@runejs/common';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { told } from './util/told';

/**
 * Whoever the client shows can be clicked on, in the corner of the view too: 15 tiles off each way, which is 21 as the crow flies, and was
 * dropped without a word. So can an object three chunks away, which the client shows since it draws so far.
 */
describe('a click on what stands far off', () => {
    const HERE = { x: 3277, y: 3234 };
    /** The corner of what the client shows of people. */
    const CORNER = { x: HERE.x + 15, y: HERE.y - 15 };
    const INVENTORY_TAB = 3;
    const BONES = 'rs:bones';
    /** The Duel Arena's west gate: four chunks east of here, and three from where it is clicked. */
    const GATE = { x: 3312, y: 3234, id: 3197 };
    const THREE_CHUNKS_OFF = { x: GATE.x - 25, y: GATE.y };
    const FIRST_OPTION = 30;
    const PLAY = 240_000;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let man: Npc;
    const me = (): Player => scene.world.findPlayer(scene.username)!;
    const them = (): Player => scene.world.playerList.find((each): each is Player => !!each && each !== me())!;
    const tilesOff = ({ x, y }: { x: number; y: number }): [number, number] => [
        Math.abs(me().position.x - x),
        Math.abs(me().position.y - y),
    ];
    const puts = async (who: Player, { x, y }: { x: number; y: number }) => {
        who.interaction.cancel();
        who.interfaceState.closeAllSlots();
        who.walkingQueue.clear();
        who.teleport(new Position(x, y, 0));
        await time.advance(4);
    };
    /** Clicks them from the corner, and gives how many tiles off they were and are, and what was said. */
    const click = async (ref: () => Promise<string>, option: string, at: { x: number; y: number }) => {
        await puts(me(), HERE);
        expect(tilesOff(at)).toEqual([15, 15]);
        const lines = told(me());
        if (option === 'Use') {
            await player.openTab(INVENTORY_TAB);
            await time.advance(1);
            await player.click(`item:${me().inventory.findIndex(gameId(BONES))}`, 'Use');
            await time.advance(1);
        }
        await clickInView(player, time, await ref(), option);
        for (let tick = 0; tick < 40 && Math.max(...tilesOff(at)) > 1; tick++) {
            await time.advance(1);
        }
        await time.advance(2);
        return { off: Math.max(...tilesOff(at)), lines };
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1515 });
        man = await scene.spawnNpc('rs:man', CORNER);
        scene.placePlayer({ at: { ...HERE, level: 0 }, inventory: [gameId(BONES)], settings: { runEnabled: true } });
        scene.placeSecondPlayer({ at: { ...CORNER, x: CORNER.x + 6, level: 0 } });
        ({ player, time } = await scene.begin());
        man.haltRandomMovement();
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it.each(['Talk-to', 'Use'])(
        'has one walk up to somebody in the corner of the view: %s',
        async option => {
            const { off } = await click(async () => `npc:${man.worldIndex}`, option, CORNER);
            expect(off).toBeLessThanOrEqual(1);
        },
        PLAY,
    );

    it.each(['Follow', 'Use'])(
        'has one walk up to another player in the corner of the view: %s',
        async option => {
            const at = { x: CORNER.x, y: CORNER.y };
            man.teleport(new Position(HERE.x - 10, HERE.y, 0));
            await puts(them(), at);
            const ref = async () => (await player.look(20)).entities.find(({ type }) => type === 'player')!.ref;
            const { off } = await click(ref, option, at);
            // Who follows goes straight for them and round nothing: here they set out, and something stands in their way
            expect(off).toBeLessThanOrEqual(option === 'Follow' ? 14 : 1);
        },
        PLAY,
    );

    it(
        'has one walk to an object three chunks away and open it',
        async () => {
            await puts(me(), THREE_CHUNKS_OFF);
            const lines = told(me());
            // As the client sends an object's first option: it draws so far with its own renderer alone, which no scene plays with
            const buffer = new ByteBuffer(6);
            buffer.put(GATE.id, 'short');
            buffer.put(GATE.y, 'short');
            buffer.put(GATE.x, 'short', 'le');
            buffer.readerIndex = 0;
            incomingPackets.get(FIRST_OPTION)!.handler(me(), { packetId: FIRST_OPTION, packetSize: 6, buffer });
            const isShut = () => scene.world.findObjectAtLocation(me(), GATE.id, new Position(GATE.x, GATE.y, 0)).object !== null;
            expect(isShut()).toBe(true);
            for (let tick = 0; tick < 50 && isShut(); tick++) {
                await time.advance(1);
            }
            expect({ isShut: isShut(), lines }).toEqual({ isShut: false, lines: [] });
        },
        PLAY,
    );
});
