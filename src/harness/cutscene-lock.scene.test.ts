import type { Hold } from '@engine/world/actor/player/lock';
import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * A player held by a cutscene clicks around the Lumbridge courtyard: a walk, talking to Hans, eating bread and the
 * logout button all do nothing, and the logout button says why. Once the hold is
 * released the same clicks work again.
 */
describe('a cutscene hold', () => {
    const START = { x: 3222, y: 3218 };
    const WALK_TO = { x: 3222, y: 3214 };
    const HANS_AT = new Position(3224, 3218, 0);
    const BREAD = 2309;
    const INVENTORY_TAB = 3;
    const LOGOUT_TAB = 10;
    const LOGOUT_BUTTON = 'widget:' + ((182 << 16) | 6);

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const held: Record<string, unknown> = {};
    const freed: Record<string, unknown> = {};

    const chatOf = (observations: Observation[]) =>
        observations.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String((o as { message?: unknown }).message));
    const where = () => {
        const owner = scene.world.findPlayer(scene.username)!;
        return { x: owner.position.x, y: owner.position.y };
    };
    const breadCount = () => scene.world.findPlayer(scene.username)!.inventory.items.filter(item => item?.itemId === BREAD).length;
    const talkToHans = async () => {
        // The Hans placed here stands still; the castle's own Hans wanders
        const hans = (await player.look(6)).entities.find(
            entity => entity.type === 'npc' && entity.name === 'Hans' && entity.at.x === HANS_AT.x && entity.at.y === HANS_AT.y,
        );
        await player.click(hans!.ref, 'Talk-to');
        // Long enough to walk up to him from four tiles away and open the dialogue
        await time.advance(8);
        return (await player.look(0)).interfaces.chatbox;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 61 });
        scene.placePlayer({ at: START, inventory: [BREAD, BREAD] });
        await scene.spawnNpc('rs:hans', HANS_AT, 'WEST');
        ({ player, time } = await scene.begin());
        const owner = scene.world.findPlayer(scene.username)!;
        await player.openTab(INVENTORY_TAB);
        await time.advance(2);

        const hold: Hold = owner.lock.hold('cutscene');

        await player.walkTo(WALK_TO.x, WALK_TO.y);
        await time.advance(5);
        held.position = where();

        held.chatbox = await talkToHans();

        await player.click('item:0', 'Eat');
        await time.advance(3);
        held.bread = breadCount();

        await player.openTab(LOGOUT_TAB);
        await time.advance(2);
        await player.click(LOGOUT_BUTTON);
        held.logoutChat = chatOf((await time.advance(2)).observations);
        held.stillOnline = scene.world.findPlayer(scene.username) !== null;

        hold.release();

        await player.openTab(INVENTORY_TAB);
        await time.advance(2);
        await player.click('item:0', 'Eat');
        await time.advance(3);
        freed.bread = breadCount();

        await player.walkTo(WALK_TO.x, WALK_TO.y);
        await time.advance(8);
        freed.position = where();

        freed.chatbox = await talkToHans();
    });

    afterAll(async () => {
        await scene?.destroy();
    });

    it('ignores a walk', () => {
        expect(held.position).toEqual(START);
    });

    it('ignores talking to an NPC', () => {
        expect(held.chatbox).toBeNull();
    });

    it('ignores eating', () => {
        expect(held.bread).toBe(2);
    });

    it('refuses the logout button and says why', () => {
        expect(held.logoutChat).toContain("You can't log out during a cutscene.");
        expect(held.stillOnline).toBe(true);
    });

    it('lets the same clicks work once released', () => {
        expect(freed.bread).toBe(1);
        expect(freed.position).toEqual(WALK_TO);
        expect(freed.chatbox).not.toBeNull();
    });
});
