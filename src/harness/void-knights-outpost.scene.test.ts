import { itemFamilies } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';

/** The Void Knights' ship from Port Sarim to their outpost and back, over the gangplanks at both ends, and what a Void Knight says there. */
describe("the Void Knights' Outpost", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const self = () => scene.world.findPlayer(scene.username)!;
    const at = () => `${self().position.x},${self().position.y},${self().position.level}`;
    const goTo = async (x: number, y: number) => {
        self().teleport(new Position(x, y));
        await time.advance(3);
    };
    const talkTo = async (key: string, choices: string[]): Promise<string> => {
        const npc = scene.world.npcList.find(each => each?.key === key)!;
        await goTo(npc.position.x, npc.position.y);
        await clickInView(player, time, `npc:${npc.worldIndex}`, 'Talk-to');
        return talkThrough(player, time, choices);
    };
    /** The talk is over as the ship sails, and a box tells of the landing. */
    const lands = async (line: string): Promise<void> => {
        const chat = new Conversation(player, time);
        await chat.until(line, 20);
        await chat.answer('Click here to continue');
    };
    /** Over the gangplank of that id, by the name the client has for it. */
    const cross = async (id: number) => {
        const { entities } = await player.look(4);
        const plank = entities.find(entity => entity.type === 'object' && entity.id === id);
        if (!plank) {
            throw new Error(`No gangplank ${id} in sight of ${at()}.`);
        }
        await clickInView(player, time, plank.ref, 'Cross');
        await time.advance(5);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 105, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { x: 3041, y: 3203 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is sailed to with the Squire of Port Sarim', async () => {
        const said = await talkTo('rs:squire:3801', ['Where does this ship go?', "I'd like to go to your outpost."]);
        expect(said).toContain("It's a small island just off Karamja.");
        await lands('The ship arrives at the Void Knight outpost.');
        expect(at()).toBe('2662,2676,1');
        const hatch = (await player.look(4)).entities.find(({ type, id }) => type === 'object' && id === 287)!;
        await clickInView(player, time, hatch.ref, 'Climb-down');
        const chat = new Conversation(player, time);
        await chat.until("I don't trust that ladder.", 10);
        await chat.answer('Click here to continue');
        expect(self().position.level).toBe(1);
    });

    it('is walked onto, and the ship back on board, over its gangplank', async () => {
        await cross(14307);
        expect(at()).toBe('2659,2676,0');
        await cross(14306);
        expect(at()).toBe('2662,2676,1');
    });

    it('is the home of the Void Knights', async () => {
        const said = await talkTo('rs:void_knight:3787', ['What is this place?', 'What invaders?', 'How can I help?']);
        expect(said).toContain('From here we send launches out to the nearby islands to beat back the invaders.');
        expect(said).toContain("If you go and wait in the lander there that'd really help.");
    });

    it('has a smith who mends worn Barrows armour for coins', async () => {
        const [helm, coins] = [gameId('rs:dharoks_helm'), gameId('rs:coins')];
        self().inventory.clear();
        self().giveItem(itemFamilies.wear({ itemId: helm, amount: 1 }, 500));
        self().giveItem({ itemId: coins, amount: 30_100 });
        const smith = scene.world.npcList.find(each => each?.key === 'rs:squire:3797')!;
        await goTo(smith.position.x, smith.position.y);
        await player.openTab(3);
        await time.advance(1);
        await player.click('item:0', 'Use');
        await player.click(`npc:${smith.worldIndex}`, 'Use');
        const said = await talkThrough(player, time, ['Repair that item: 30000 coins.']);
        expect(said).toContain('There you go, happy doing business with you!');
        expect(self().inventory.amount(coins)).toBe(100);
        expect(self().inventory.items[0]).toEqual({ itemId: helm, amount: 1 });
    });

    it.each([
        ['rs:squire:3799', 'Void Knight General Store'],
        ['rs:squire:3796', 'Void Knight Archery Store'],
        ['rs:squire:3798', 'Void Knight Magic Store'],
    ])('has %s sell from the %s when asked', async (squire, shop) => {
        const said = await talkTo(squire, ['What do you have for sale?']);
        expect(said).toContain('Hi, how can I help you?');
        await time.advance(2);
        expect(JSON.stringify(await player.interfaces())).toContain(shop);
        self().interfaceState.closeAllSlots();
        await time.advance(1);
    });

    /** Each where it stands open on the map, and the edge of the wall it shuts: the tile, and the way it faces there. */
    it.each([
        [2652, 2664, 2653, 2664, 0],
        [2653, 2659, 2654, 2659, 0],
        [2658, 2655, 2658, 2656, 3],
        [2663, 2660, 2662, 2660, 2],
    ])('has the open door at %d,%d shut into its wall, and open again', async (x, y, shutX, shutY, orientation) => {
        const doorAt = async (id: number) =>
            (await player.look(4)).entities.find(entity => entity.type === 'object' && entity.id === id && Math.abs(entity.at.x - x) < 2);
        await goTo(x, y);
        await clickInView(player, time, (await doorAt(17115))!.ref, 'Close');
        await time.advance(3);
        const shut = await doorAt(17114);
        expect([shut?.at.x, shut?.at.y]).toEqual([shutX, shutY]);
        const [{ orientation: faces }] = self().instance.getTileModifications(new Position(shutX, shutY)).mods.spawnedObjects;
        expect(faces).toBe(orientation);
        await clickInView(player, time, shut!.ref, 'Open');
        await time.advance(3);
        const open = await doorAt(17115);
        expect([open?.at.x, open?.at.y]).toEqual([x, y]);
    });

    it('is left for Port Sarim', async () => {
        const said = await talkTo('rs:squire:3800', ["I'd like to go back to Port Sarim please."]);
        expect(said).toContain('Ok, but please come back soon and help us.');
        await lands('The ship arrives at Port Sarim.');
        expect(at()).toBe('3041,3199,1');
        await cross(14305);
        expect(at()).toBe('3041,3202,0');
        await cross(14304);
        expect(at()).toBe('3041,3199,1');
    });
});
