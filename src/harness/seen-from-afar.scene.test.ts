import { gameId } from '@engine/config/item-keys';
import { objectIds } from '@engine/world/config/object-ids';
import * as statRandom from '@engine/world/skill-util/stat-random';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * What one player does is seen by another three chunks away, as in Lost City 377 (BuildArea.rebuildZones): the Duel Arena's west gate, from
 * the last tile from which it lies three chunks off and not two.
 */
describe('what happens three chunks away', () => {
    const WATCHER = { x: 3295, y: 3234 };
    /** From here on the gate's chunk is not among those the watcher's client is kept in step with. */
    const AWAY = { x: 3275, y: 3234 };
    const DOER = { x: 3314, y: 3234 };
    const GATE = { x: 3312, y: 3234 };
    const [SHUT, OPEN] = [3197, 4139];
    const PLATE = gameId('rs:rune_platebody');
    /** What is dropped is its owner's alone for a hundred ticks. */
    const REVEALED = 102;
    /** The longest a fire burns, and its ashes lie. */
    const BURNT_OUT = 255;
    /** Where pictures of it go, when somebody wants them. */
    const stills = process.env.RUNEJS_STILLS;
    const FAR = 30;
    let scene: Scene;
    let watcher: PlayerChannel;
    let doer: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;

    const still = async (name: string): Promise<void> => {
        if (stills) {
            await watcher.screenshot(`${stills}/${name}.png`);
        }
    };
    /** What the watcher's client has beyond the gate. */
    const seen = async () => {
        const { entities, groundItems } = await watcher.look(FAR);
        const objects = entities.filter(({ type, at }) => type === 'object' && at.x >= GATE.x - 1 && at.x <= GATE.x + 4);
        return {
            shut: objects.some(({ id }) => id === SHUT),
            open: objects.some(({ id }) => id === OPEN),
            fire: objects.some(({ id }) => id === objectIds.fire),
            items: groundItems.filter(({ at }) => at.x >= GATE.x && at.x <= GATE.x + 4).map(({ id }) => id),
        };
    };
    const clickGate = async (option: 'Open' | 'Close'): Promise<void> => {
        const id = option === 'Open' ? SHUT : OPEN;
        const gate = (await doer.look(6)).entities.find(entity => entity.type === 'object' && entity.id === id)!;
        await doer.click(gate.ref, option);
        await time.advance(5);
    };
    const walk = async (to: { x: number; y: number }): Promise<void> => {
        await watcher.walkTo(to.x, to.y);
        for (let tick = 0; tick < 40 && self().position.x !== to.x; tick++) {
            await time.advance(1);
        }
        await time.advance(1);
        expect(self().position).toMatchObject(to);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 377 });
        scene.placePlayer({ at: WATCHER });
        scene.placeSecondPlayer({ at: DOER, inventory: [PLATE, gameId('rs:tinderbox'), gameId('rs:logs')] });
        const begun = await scene.begin();
        [watcher, doer, time] = [begun.player, begun.second!, begun.time];
        await doer.openTab(3);
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is seen as it happens: a thing dropped, a gate opened, a fire lit', async () => {
        await still('before');
        expect(await seen()).toEqual({ shut: true, open: false, fire: false, items: [] });
        await doer.click('item:0', 'Drop');
        await time.advance(REVEALED);
        await still('dropped');
        const dropped = await seen();
        await clickGate('Open');
        await still('opened');
        const opened = await seen();
        await doer.walkTo(DOER.x + 1, DOER.y + 1);
        await time.advance(4);
        const roll = jest.spyOn(statRandom, 'statRandom').mockReturnValue(true);
        await doer.click('item:1', 'Use');
        await time.advance(1);
        await doer.click('item:2', (await doer.menuFor('item:2')).menu.find(({ option }) => option.startsWith('Use'))!.option);
        await time.advance(6);
        roll.mockRestore();
        await still('lit');
        expect(dropped.items).toEqual([PLATE]);
        expect(opened).toMatchObject({ shut: false, open: true });
        expect(await seen()).toEqual({ shut: false, open: true, fire: true, items: [PLATE] });
    }, 240_000);

    it('is as it has become meanwhile when one comes back, each chunk told of once', async () => {
        await walk(AWAY);
        await clickGate('Close');
        const plate = (await doer.look(8)).groundItems.find(({ id }) => id === PLATE)!;
        await doer.click(plate.ref, 'Take');
        await time.advance(BURNT_OUT);
        const told = jest.spyOn(self().outgoingPackets, 'clearChunk');
        await walk(WATCHER);
        const chunks = told.mock.calls.map(([{ position }]) => `${position.x},${position.y}`);
        told.mockRestore();
        await still('back');
        expect(await seen()).toEqual({ shut: true, open: false, fire: false, items: [] });
        expect(chunks.length).toBeGreaterThan(0);
        expect(new Set(chunks).size).toBe(chunks.length);
    }, 240_000);
});
