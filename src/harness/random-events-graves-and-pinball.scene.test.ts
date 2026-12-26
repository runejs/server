import { gameId } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';
import { hitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { bringEvent, eventOver, eventWith } from '@plugins/random-events/core/events';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';
import { leaveRoom } from './util/leave-room';

/**
 * Leo's graves and the pinball table (plans/server/review/random-events.md, part 9): the coffins sorted by what lies in them and what the
 * stones show, once wrong and then right; ten posts, with a wrong one and a try at the exit among them.
 */
const FIELD = new Position(3222, 3218, 0);
const GRAVES = [
    [1924, 4996, 1924, 4998],
    [1926, 4999, 1926, 5001],
    [1928, 4996, 1928, 4998],
    [1930, 4999, 1930, 5001],
    [1932, 4996, 1932, 4998],
];
/** One thing of each owner's, by the sign on their stone. */
const OWNERS: [sign: number, thing: string][] = [
    [7614, 'rs:item:7603'],
    [7615, 'rs:item:7604'],
    [7616, 'rs:item:7607'],
    [7617, 'rs:item:7610'],
    [7618, 'rs:item:7608'],
];
const POSTS: Record<number, [x: number, y: number]> = {
    15001: [1967, 5046],
    15003: [1969, 5049],
    15005: [1972, 5050],
    15007: [1975, 5049],
    15009: [1977, 5046],
};
const STONE = 143;
const FLASHES = 4005;

describe('the graveyard and the pinball table', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let talk: Conversation;

    const me = (): Player => scene.world.findPlayer(scene.username)!;
    const held = (key: string): number => me().inventory.amount(gameId(key));
    const inTheWorld = (): boolean => me().instance === scene.world.globalInstance;
    const until = async (done: () => boolean, ticks: number): Promise<Observation[]> => {
        const seen: Observation[] = [];
        for (let tick = 0; tick < ticks && !done(); tick++) {
            seen.push(...(await time.advance(1)).observations);
        }
        expect(done()).toBe(true);
        return seen;
    };
    const wentHome = (): void => {
        expect(me().position.equals(FIELD)).toBe(true);
        expect(eventWith(me())).toBeUndefined();
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2220 });
        scene.placePlayer({ at: FIELD, skills: { hitpoints: 50 } });
        ({ player, time } = await scene.begin());
        talk = new Conversation(player, time);
    }, 300_000);

    beforeEach(async () => {
        await leaveRoom(me(), time);
        eventOver(me());
        me().interfaceState.closeAllSlots();
        me().inventory.clear();
        await time.advance(10);
        me().teleport(FIELD.copy());
        setHitpoints(me(), 50);
        await time.advance(2);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('is a graveyard to be put right', async () => {
        me().giveItem({ itemId: gameId('rs:coins'), amount: 900 });
        expect(bringEvent(me(), 'gravedigger', { work: 'burying' })).toBe(true);
        await until(() => !inTheWorld(), 14);
        await talk.until("I don't know who else to turn to!", 8);
        await talk.answer('Click here to continue');
        await talk.until("I've put the wrong coffins into these graves.", 4);
        await talk.answer('Click here to continue');
        await talk.until('bury it in the grave with the correct gravestone.', 4);
        await talk.answer('Click here to continue');
        await until(() => me().interfaceState.widgetOpen('screen', 220), 4);
        me().interfaceState.closeAllSlots();
        await time.advance(1);

        const coffins = (): number[] =>
            me().inventory.items.flatMap(item => (item && item.itemId >= 7587 && item.itemId <= 7591 ? [item.itemId] : []));
        const takes = async (grave: number): Promise<void> => {
            const [x, y] = GRAVES[grave];
            const before = coffins().length;
            await clickInView(player, time, `object:${12721 + grave}@${x},${y}`, 'Take-Coffin');
            await until(() => coffins().length === before + 1, 20);
            await time.advance(2);
        };
        const puts = async (coffin: number, grave: number): Promise<void> => {
            const [x, y] = GRAVES[grave];
            const before = coffins().length;
            await player.openTab(3);
            await time.advance(1);
            await player.click(`item:${me().inventory.findIndex(coffin)}`, 'Use');
            await time.advance(1);
            const ref = `object:${12726 + grave}@${x},${y}`;
            const { menu } = await player.menuFor(ref);
            await player.click(ref, menu.find(({ option }) => option.startsWith('Use'))!.option);
            await until(() => coffins().length === before - 1, 20);
            await time.advance(2);
        };
        /** Whose stone and whose coffin, by what the client is shown. */
        const ownerOfStone = async (grave: number): Promise<number> => {
            const [, , x, y] = GRAVES[grave];
            await clickInView(player, time, `object:${12716 + grave}@${x},${y}`, 'Read');
            // Told by what the client is sent, not by the world: the packet comes some ticks after the window opens
            const signs: number[] = [];
            for (let tick = 0; tick < 25 && signs.length === 0; tick++) {
                const { observations } = await time.advance(1);
                signs.push(...observations.filter(o => o.type === 'message.SetWidgetItemModel').map(o => Number(o.itemId)));
            }
            expect(signs).toHaveLength(1);
            const [sign] = signs;
            // The stone fills the view, and is shut by its own cross
            expect(me().interfaceState.widgetOpen('screen', STONE)).toBe(true);
            // The button of its cross is there only under the mouse
            await player.click(`widget:${(STONE << 16) | 4}`, 'Close');
            await time.advance(2);
            expect(me().interfaceState.widgetOpen('screen', STONE)).toBe(false);
            return OWNERS.findIndex(([shown]) => shown === sign);
        };
        const ownerOfCoffin = async (coffin: number): Promise<number> => {
            await player.openTab(3);
            await time.advance(1);
            await player.click(`item:${me().inventory.findIndex(coffin)}`, 'Check');
            const { observations } = await time.advance(2);
            const inside = observations.filter(o => o.type === 'message.SetWidgetItemModel').map(o => Number(o.itemId));
            expect(inside).toHaveLength(9);
            me().interfaceState.closeAllSlots();
            await time.advance(1);
            return OWNERS.findIndex(([, thing]) => inside.includes(gameId(thing)));
        };

        for (let grave = 0; grave < 5; grave++) {
            await takes(grave);
        }
        // The mausoleum takes the coins to the bank, but no coffin
        await clickInView(player, time, 'object:12731@1927,5004', 'Deposit');
        await until(() => me().interfaceState.hasAnyOpen(), 20);
        const said = jest.spyOn(me(), 'sendMessage');
        const { depositToBank } = await import('@plugins/objects/bank/bank.plugin');
        const [first] = coffins();
        const slot = me().inventory.findIndex(first);
        depositToBank({ player: me(), itemId: first, itemSlot: slot } as Parameters<typeof depositToBank>[0], 1);
        expect(said).toHaveBeenCalledWith('A magical force prevents you from banking this item!');
        said.mockRestore();
        expect(coffins()).toHaveLength(5);
        me().interfaceState.closeAllSlots();
        await time.advance(1);

        const stones: number[] = [];
        for (let grave = 0; grave < 5; grave++) {
            stones.push(await ownerOfStone(grave));
        }
        expect([...stones].sort()).toEqual([0, 1, 2, 3, 4]);
        const byOwner = new Map<number, number>();
        for (const coffin of coffins()) {
            byOwner.set(await ownerOfCoffin(coffin), coffin);
        }
        expect(byOwner.size).toBe(5);

        // The first two the wrong way round
        const wrong = [stones[1], stones[0], stones[2], stones[3], stones[4]];
        for (let grave = 0; grave < 5; grave++) {
            await puts(byOwner.get(wrong[grave])!, grave);
        }
        const finished = async (): Promise<void> => {
            const leo = (await player.look(20)).entities.find(({ name }) => name === 'Leo')!;
            await clickInView(player, time, leo.ref, 'Talk-to');
            await talk.until('There, finished!', 20);
            await talk.answer('There, finished!');
            await talk.until('There, finished!', 3);
            await talk.answer('Click here to continue');
        };
        await finished();
        expect((await talk.through([])).join(' ')).toContain("it's just not right.");
        await takes(0);
        await takes(1);
        await puts(byOwner.get(stones[0])!, 0);
        await puts(byOwner.get(stones[1])!, 1);
        await finished();
        expect((await talk.through([])).join(' ')).toContain("Wonderful! That's taken care of all of them.");
        await until(inTheWorld, 10);
        await time.advance(1);
        wentHome();
        expect(['rs:zombie_shirt', 'rs:zombie_boots', 'rs:coins'].map(held)).toEqual([1, 1, 900]);
        expect(coffins()).toEqual([]);
    }, 900_000);

    it('begins again for one who logs out among the graves, with no coffin left over', async () => {
        bringEvent(me(), 'gravedigger', { work: 'burying' });
        await until(() => !inTheWorld(), 14);
        await time.advance(3);
        me().giveItem(gameId('rs:coffin'));
        await scene.relog(time);
        await time.advance(3);
        expect([inTheWorld(), held('rs:coffin')]).toEqual([false, 0]);
        await leaveRoom(me(), time);
        wentHome();
    }, 300_000);

    it('is a pinball table, and ten posts in a row', async () => {
        // Before they set off: the first post is lit as the room is made ready for them
        const lit = jest.spyOn(WorldInstance.prototype, 'animateGameObject');
        expect(bringEvent(me(), 'pinball')).toBe(true);
        let flashing = 0;
        await until(() => !inTheWorld(), 14);
        const follow = (): void => {
            for (const [{ objectId }, animation] of lit.mock.calls.splice(0)) {
                if (animation === FLASHES) {
                    flashing = objectId;
                }
            }
        };
        // The first one flashes for the player, whose client has the room only a tick after they land
        const { observations: first } = await time.advance(1);
        expect(first.filter(o => o.type === 'message.RotateAnimateObject').map(o => o.animationId)).toEqual([FLASHES]);
        await talk.until('You have to score 10 points by tagging the flashing pillars.', 8);
        // The old man himself stands beside them for as long as he explains it
        const oldMan = (): Npc | undefined =>
            scene.world.npcList.find(npc => npc?.exists && npc.key === 'rs:mysterious_old_man' && npc.instance === me().instance);
        expect(oldMan()?.position.distanceBetween(me().position)).toBe(1);
        await talk.through([]);
        // The camera is theirs until he has gone, and then somewhere else about the table every ten ticks (the film of 26 December 2006)
        const { observations } = await time.advance(32);
        expect(oldMan()).toBeUndefined();
        const jumps = observations.filter(o => o.type === 'message.CutsceneCameraMoveTo' && Number(o.speedScale) === 100).map(o => o.tick);
        expect(jumps.length).toBeGreaterThanOrEqual(3);
        expect(new Set(jumps.slice(1).map((tick, index) => tick - jumps[index]))).toEqual(new Set([10]));
        expect((await player.cutsceneCamera())?.active).toBe(true);
        follow();
        expect(flashing).not.toBe(0);
        const score = async (): Promise<string> =>
            Object.values((await player.interfaces()).widgets)
                .flat()
                .find(widget => widget?.text?.startsWith('Score :'))?.text ?? '';
        const tag = async (post: number): Promise<void> => {
            const [x, y] = POSTS[post];
            await clickInView(player, time, `object:${post}@${x},${y}`, 'Tag');
            await until(() => lit.mock.calls.some(([{ objectId }, animation]) => objectId in POSTS && animation !== FLASHES), 25);
            await time.advance(1);
            follow();
        };
        await tag(flashing);
        await tag(flashing);
        expect(await score()).toBe('Score : 2');
        await tag(Number(Object.keys(POSTS).find(post => Number(post) !== flashing)));
        expect(await score()).toBe('Score : 0');
        await tag(flashing);
        // The way out is not yet for them
        const hitpoints = hitpointsOf(me());
        await clickInView(player, time, 'object:15010@1971,5036', 'Exit');
        const blow = await until(() => hitpointsOf(me()) < hitpoints, 25);
        // Each with the arm that is theirs, Flippa and Tilt: the old man, who has been and gone, is not one of them
        const swung = blow.filter(o => o.type === 'npc.animation').map(o => [Number(o.id), Number(o.animation)]);
        expect(swung.sort()).toEqual([
            [3912, 4007],
            [3913, 4008],
        ]);
        await time.advance(3);
        expect(await score()).toBe('Score : 0');
        expect([inTheWorld(), me().position.y >= 5043]).toEqual([false, true]);
        for (let tagged = 0; tagged < 10; tagged++) {
            await tag(flashing);
        }
        expect((await player.cutsceneCamera())?.active ?? false).toBe(false);
        await clickInView(player, time, 'object:15010@1971,5036', 'Exit');
        await until(inTheWorld, 25);
        await time.advance(1);
        wentHome();
        const gems = ['sapphire', 'emerald', 'ruby', 'diamond'].reduce((sum, gem) => sum + held(`rs:${gem}:noted`), 0);
        expect([2, 5]).toContain(gems);
    }, 900_000);
});
