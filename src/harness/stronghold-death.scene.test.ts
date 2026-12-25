import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { doorOpenOffset } from '@plugins/objects/doors/walk-through-door';
import { DEATH, betweenDoors } from '@plugins/world/stronghold/doors';
import { filestore } from '@server/game/game-server';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { answer, asked, whereDoorsAsk } from './util/door-questions';

/**
 * The Stronghold of Security's last floor: the way down to it, its doors, the Cradle of Life for one who comes first, who swaps their boots
 * and who has lost them, the portal, the bone chains, and the skull sceptre joined of its pieces and used up.
 */
describe('the Stronghold of Security, Sepulchre of Death', () => {
    const START = '2358,5215';
    const SURFACE = '3081,3421';
    const INVENTORY_TAB = 3;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let chat: Conversation;

    const self = () => scene.world.findPlayer(scene.username)!;
    const at = () => `${self().position.x},${self().position.y}`;
    const goTo = async (x: number, y: number) => {
        self().teleport(new Position(x, y));
        await time.advance(3);
    };
    const lines = async () => (await player.look()).chat.map(({ text }) => text);
    const has = (key: string) => self().inventory.has(gameId(key));
    const usePortal = async () => {
        await goTo(2364, 5212);
        await player.click('object:16050@2365,5212', 'Use');
        await time.advance(5);
    };
    const searchCradle = async (choices: string[]) => {
        await goTo(2344, 5215);
        await player.click('object:16047@2344,5214', 'Search');
        return talkThrough(player, time, choices);
    };
    const slotOf = (key: string) => self().inventory.findIndex(gameId(key));
    const useOn = async (used: string, on: string) => {
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click(`item:${slotOf(used)}`, 'Use');
        await player.click(`item:${slotOf(on)}`, 'Use');
        return talkThrough(player, time);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 105 });
        scene.placePlayer({ at: { x: 2148, y: 5283 } });
        ({ player, time } = await scene.begin());
        self().inventory.clear();
        chat = new Conversation(player, time);
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has every door of the floor between a room and a passage', () => {
        const doors = filestore.regionStore
            .getLandscapeFile(36, 81)!
            .landscapeObjects.filter(({ objectId }) => DEATH.doors.includes(objectId));
        expect(doors).toHaveLength(DEATH.gaps.length * 4);
        for (const door of doors) {
            const [dx, dy] = doorOpenOffset(door);
            const sides = [betweenDoors(DEATH, door.x, door.y), betweenDoors(DEATH, door.x + dx, door.y + dy)];
            expect([door.x, door.y, ...sides.sort()]).toEqual([door.x, door.y, false, true]);
        }
    });

    it('is gone down to from the Pit of Pestilence', async () => {
        await player.click('object:16115@2148,5284', 'Climb-down');
        await chat.until('Are you sure you want to climb down?');
        await time.advance(1);
        await chat.click('Yes, I know that it may be dangerous down there!');
        await time.advance(3);
        expect(at()).toBe(START);
    });

    it(
        'has a Portal of Death that asks',
        whereDoorsAsk(async () => {
            await goTo(2356, 5221);
            await player.click('object:16043@2356,5221', 'Open');
            await answer(chat, time, await asked(chat), true);
            expect(await chat.text()).toContain('Portal of Death');
            await chat.click('Click here to continue');
            await time.advance(3);
            expect(at()).toBe('2356,5222');
        }),
    );

    it('gives a pair of boots and the last emote at the Cradle of Life, and opens its portal', async () => {
        await usePortal();
        expect(at()).not.toBe('2341,5219');
        const said = await searchCradle(["I'll take the colourful ones!"]);
        expect(said).toContain('million dead adventurers...');
        expect(said).toContain('....welcome adventurer... you have a choice....');
        expect(said).not.toContain('You appear to have lost your boots!');
        expect(said).toContain("You have unlocked the 'Stamp Foot' emote.");
        expect(has('rs:fancy_boots')).toBe(true);
        expect(self().savedMetadata.unlockedEmotes).toContain('STAMP');
        await usePortal();
        expect(at()).toBe('2341,5219');
    });

    it('swaps the pair for the other style, or leaves it', async () => {
        await searchCradle(["No thanks, I'll keep these!"]);
        expect(has('rs:fancy_boots')).toBe(true);
        await searchCradle(["Yes, I'd like the other pair instead please!"]);
        expect(has('rs:fancy_boots')).toBe(false);
        expect(has('rs:fighting_boots')).toBe(true);
    });

    it('replaces a lost pair', async () => {
        self().inventory.clear();
        const said = await searchCradle(["I'll take the fighting ones!"]);
        expect(said).toContain('You appear to have lost your boots!');
        expect(has('rs:fighting_boots')).toBe(true);
    });

    it.each([
        [
            'the bone chain by the cradle for the village',
            [2350, 5214],
            '2350,5215',
            SURFACE,
            'You shin up the rope, squeeze through a passage then climb a ladder.',
        ],
        [
            'its other bone chain for its start',
            [2309, 5239],
            '2309,5240',
            START,
            'You climb up the ladder which seems to twist and wind in all directions.',
        ],
    ] as const)('is left by %s', async (_, [x, y], chain, to, line) => {
        await goTo(x, y);
        await player.click(`object:16048@${chain}`, 'Climb-up');
        await time.advance(5);
        expect(at()).toBe(to);
        expect(await lines()).toContain(line);
    });

    it('is left by its ladder for the Pit of Pestilence', async () => {
        await goTo(2358, 5215);
        await player.click('object:16049@2358,5216', 'Climb-up');
        await time.advance(5);
        expect(at()).toBe('2123,5252');
    });

    it('has a skull sceptre of four pieces, which takes the player to the village five times', async () => {
        self().inventory.clear();
        for (const piece of ['rs:right_skull_half', 'rs:left_skull_half', 'rs:bottom_of_sceptre', 'rs:top_of_sceptre']) {
            self().giveItem(piece);
        }
        await time.advance(1);
        expect(await useOn('rs:left_skull_half', 'rs:right_skull_half')).toContain('perhaps they are to be mounted on something?');
        expect(await useOn('rs:top_of_sceptre', 'rs:bottom_of_sceptre')).toContain('designed to have something on top.');
        expect(await useOn('rs:strange_skull', 'rs:runed_sceptre')).toContain('great magical power at work here.');
        for (let charges = 4; charges >= 0; charges--) {
            await goTo(2344, 5215);
            await player.openTab(INVENTORY_TAB);
            await time.advance(1);
            await player.click(`item:${slotOf('rs:skull_sceptre')}`, 'Invoke');
            await time.advance(6);
            expect(at()).toBe(SURFACE);
            expect(has('rs:skull_sceptre')).toBe(charges > 0);
            expect(await lines()).toContain(
                charges > 0 ? `Your Skull Sceptre has ${charges} charges left.` : 'Your staff crumbles to dust as you use its last charge.',
            );
        }
    });
});
