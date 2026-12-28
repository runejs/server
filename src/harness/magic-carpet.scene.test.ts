import { gameId } from '@engine/config/item-keys';
import { defaultPlayerTabWidgets } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { rideCarpet } from '@plugins/travel/magic-carpets';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';

/**
 * The magic carpets of the desert: a ride bought from a Rug Merchant, and every ride there is, flown over the tiles, in the
 * ticks and to the place OSRS records.
 */
const SHANTAY_PASS = { x: 3310, y: 3110 };
const SOPHANEM = { x: 3288, y: 2814 };
/** The client's name for the camera going back to the player. */
const CAMERA_RESET = 'message.CutsceneExit';
/** Each ride, the ticks from the carpet's rise to its landing, and the tile stepped off onto. */
const RIDES: [string, string, number, [number, number]][] = [
    ['shantay_pass', 'pollnivneach_north', 56, [3350, 3003]],
    ['pollnivneach_north', 'shantay_pass', 50, [3309, 3110]],
    ['shantay_pass', 'bedabin_camp', 71, [3181, 3045]],
    ['bedabin_camp', 'shantay_pass', 66, [3309, 3110]],
    ['shantay_pass', 'uzer', 60, [3470, 3113]],
    ['uzer', 'shantay_pass', 56, [3309, 3110]],
    ['pollnivneach_south', 'nardah', 28, [3402, 2916]],
    ['nardah', 'pollnivneach_south', 29, [3352, 2941]],
    ['pollnivneach_south', 'sophanem', 62, [3286, 2813]],
    ['sophanem', 'pollnivneach_south', 65, [3352, 2941]],
    ['pollnivneach_south', 'menaphos', 78, [3246, 2813]],
    ['menaphos', 'pollnivneach_south', 78, [3352, 2941]],
];
/** The tick after the rise that the camera follows the rider again, as the raw recordings have it. */
const CAMERA_FREE: Record<string, number> = {
    'sophanem>pollnivneach_south': 3,
    'pollnivneach_south>nardah': 1,
    'nardah>pollnivneach_south': 4,
    'shantay_pass>uzer': 4,
    'shantay_pass>pollnivneach_north': 4,
    'pollnivneach_north>shantay_pass': 4,
    'uzer>shantay_pass': 2,
    'menaphos>pollnivneach_south': 2,
    'pollnivneach_south>sophanem': 7,
    'shantay_pass>bedabin_camp': 4,
    'bedabin_camp>shantay_pass': 2,
    'pollnivneach_south>menaphos': 7,
};
/** Two tiles from each rug, where a rider sets out from. */
const BESIDE: Record<string, [number, number]> = {
    shantay_pass: [3310, 3110],
    bedabin_camp: [3182, 3045],
    pollnivneach_north: [3350, 3004],
    pollnivneach_south: [3353, 2941],
    uzer: [3471, 3113],
    nardah: [3403, 2916],
    sophanem: [3287, 2813],
    menaphos: [3247, 2813],
};

describe('the magic carpets', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let chat: Conversation;
    const self = () => scene.world.findPlayer(scene.username)!;
    const at = (): [number, number] => [self().position.x, self().position.y];
    const coins = () => self().inventory.amount(gameId('rs:coins'));
    const goTo = async (x: number, y: number) => {
        self().teleport(new Position(x, y, 0));
        await time.advance(4);
    };
    const give = (amount: number) => {
        self().inventory.clear();
        // Water for the desert: a blow of its thirst would close a merchant's chat
        self().giveItem({ itemId: gameId('rs:waterskin_4'), amount: 1 });
        if (amount) {
            self().giveItem({ itemId: gameId('rs:coins'), amount });
        }
    };
    const talkTo = async (name: string) => {
        const merchant = (await player.look(12)).entities.find(entity => entity.type === 'npc' && entity.name === name)!;
        // He strolls about, and may stand beyond the edge of the picture
        await clickInView(player, time, merchant.ref, 'Talk-to');
        await time.advance(3);
    };
    const animations = (seen: Observation[]) => seen.filter(({ type }) => type === 'self.animation').map(({ id }) => id);
    /** Until the player is let go of, and what the client saw. */
    const fly = async (): Promise<Observation[]> => {
        const seen: Observation[] = [];
        for (let tick = 0; tick < 12 && !self().lock.has('cutscene'); tick++) {
            seen.push(...(await time.advance(1)).observations);
        }
        for (let tick = 0; tick < 110 && self().lock.has('cutscene'); tick++) {
            seen.push(...(await time.advance(1)).observations);
        }
        return seen;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 499, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: SHANTAY_PASS, skills: { hitpoints: 99 } });
        ({ player, time } = await scene.begin());
        chat = new Conversation(player, time);
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('sells a ride to Pollnivneach for 200 coins, and flies there', async () => {
        give(250);
        self().setRunEnergy(5000);
        await talkTo('Rug Merchant');
        const heard = (await chat.through(['Yes please.', 'I want to travel to Pollnivneach.'])).join(' ');
        for (const line of [
            'Greetings, desert traveler.',
            'to the North of',
            'There is a fare for this service you know',
            'Here you go.',
        ]) {
            expect(heard).toContain(line);
        }
        expect(heard).not.toContain('I want to travel to Uzer.');
        // Nor to the Bedabin, before The Tourist Trap
        expect(heard).not.toContain('Bedabin camp.');
        expect(coins()).toBe(50);
        const seen = await fly();
        expect(animations(seen)).toEqual(expect.arrayContaining([2266, 2262, 2263]));
        expect(at()).toEqual([3350, 3003]);
        await time.advance(2);
        expect((await player.look(0)).self.position).toEqual({ x: 3350, y: 3003 });
        expect([self().shownInHand, self().stanceOverride, self().camera.active]).toEqual([null, null, false]);
        expect(self().runEnergy).toBeLessThan(5400);
        expect(self().runEnergy).toBeGreaterThanOrEqual(5000);
        // And away on foot
        await player.walkTo(3350, 3006);
        await time.advance(5);
        expect(at()).toEqual([3350, 3006]);
    });

    it.each([
        ['a weapon in hand', 1000, true, 'You must unequip all your weapons before you can fly on a carpet.'],
        ['too few coins', 199, false, 'costs 200 gold'],
    ])('flies nobody with %s', async (_, amount, armed, line) => {
        await goTo(SHANTAY_PASS.x, SHANTAY_PASS.y);
        give(amount);
        const told = jest.spyOn(self(), 'sendMessage');
        if (armed) {
            self().equipment.set(3, { itemId: gameId('rs:bronze_sword'), amount: 1 });
        }
        await talkTo('Rug Merchant');
        const heard = (await chat.through(['Yes please.', 'I want to travel to Pollnivneach.'])).join(' ');
        await time.advance(4);
        self().equipment.remove(3);
        expect(`${heard} ${told.mock.calls.flat().join(' ')}`).toContain(line);
        told.mockRestore();
        expect([coins(), self().lock.has('cutscene')]).toEqual([amount, false]);
    });

    it('flies to the Bedabin whoever has done The Tourist Trap', async () => {
        await goTo(SHANTAY_PASS.x, SHANTAY_PASS.y);
        give(250);
        Object.assign(self().getQuest('rs:the_tourist_trap'), { progress: 'complete', complete: true });
        await talkTo('Rug Merchant');
        await chat.through(['Yes please.', 'I want to travel to the Bedabin camp.']);
        await fly();
        expect(at()).toEqual([3181, 3045]);
    });

    it('finds the merchant outside Sophanem, though the quest that brings him is not built', async () => {
        await goTo(SOPHANEM.x, SOPHANEM.y);
        await talkTo('Rug Merchant');
        const heard = (await chat.through(['I have some questions.', 'What are you doing here?', "Thanks, I'm done here."])).join(' ');
        expect(heard).toContain('city of the dead');
        expect(heard).toContain('Come back anytime.');
    });

    it.each(RIDES)('flies from %s to %s in the recorded ticks', async (from, to, ticks, off) => {
        await goTo(...BESIDE[from]);
        const riding = rideCarpet(self(), from, to);
        let rose = -1;
        let landed = -1;
        let freed = -1;
        for (let tick = 0; tick < 110 && landed === -1; tick++) {
            const { observations } = await time.advance(1);
            const seen = animations(observations);
            if (seen.includes(2262)) {
                rose = tick;
            }
            if (freed === -1 && observations.some(({ type }) => type === CAMERA_RESET)) {
                freed = tick;
            }
            if (seen.includes(2263)) {
                landed = tick;
            }
        }
        await time.advance(3);
        await riding;
        expect([landed - rose, freed - rose, at()]).toEqual([ticks, CAMERA_FREE[`${from}>${to}`], off]);
        const { position } = (await player.look(0)).self;
        expect([position.x, position.y]).toEqual(off);
    });

    it('sets one down where they were going, as they were before, when something goes wrong in the air', async () => {
        await goTo(...BESIDE.shantay_pass);
        const rider = self();
        const tabs = jest.spyOn(rider, 'setSidebarWidget');
        const failed = rideCarpet(rider, 'shantay_pass', 'uzer').then(
            () => 'nothing went wrong',
            (error: Error) => error.message,
        );
        await time.advance(12);
        expect([rider.lock.has('cutscene'), rider.shownInHand]).toEqual([true, gameId('rs:magic_carpet')]);
        const glide = jest.spyOn(rider, 'exactMove').mockImplementation(() => {
            throw new Error('a hole in the air');
        });
        await time.advance(6);
        glide.mockRestore();
        expect(await failed).toBe('a hole in the air');
        expect(at()).toEqual([3470, 3113]);
        expect([rider.lock.has('cutscene'), rider.shownInHand, rider.stanceOverride, rider.walkingQueue.speed]).toEqual([
            false,
            null,
            null,
            null,
        ]);
        expect(rider.camera.active).toBe(false);
        // Every tab a player has that was put away has come back
        const usual = defaultPlayerTabWidgets();
        const last = new Map(tabs.mock.calls.map(([tab, widget]) => [tab, widget]));
        tabs.mockRestore();
        expect(last.size).toBeGreaterThan(5);
        expect([...last].filter(([tab, widget]) => widget === null && usual[tab] !== null)).toEqual([]);
        const { position } = (await player.look(0)).self;
        expect([position.x, position.y]).toEqual([3470, 3113]);
    });

    it('leaves one who is lost on the way where they were going', async () => {
        await goTo(...BESIDE.shantay_pass);
        const rider = self();
        const riding = rideCarpet(rider, 'shantay_pass', 'uzer').catch(() => undefined);
        await time.advance(20);
        rider.logout();
        expect([rider.position.x, rider.position.y]).toEqual([3470, 3113]);
        void riding;
    });
});
