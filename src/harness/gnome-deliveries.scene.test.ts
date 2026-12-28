import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { freeTileAround } from '@plugins/combat/core/squares';
import { deliveriesOf } from '@plugins/minigames/gnome-restaurant/orders';
import type { Observation } from './clock';
import { FrameRecorder } from './frames';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { keepJournal } from './util/journal';
import { standBeside } from './util/stand-beside';

/**
 * Aluft Aloft's deliveries: Gianne jnr., who takes on none who is untrained; an order refused, and one taken, with its box and its
 * clock; the food brought to a customer; the token and the rider it calls; and both uses of the Grand Tree's seed pod.
 */
describe("the gnome restaurant's deliveries", () => {
    const TRAINED = { cooking: 7, cocktails: 6 };
    const MINUTE = 60_000;
    const ROOTS_GIVE_BACK = 4546;
    const INVENTORY_TAB = 3;
    const VEGETABLE_BATTA_XP = 156;
    const HARD = 'The edge of the world is no limit for Aluft Aloft Food Deliveries!';

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let gianne: Npc;
    let klemfoodle: Npc;
    let seen: Observation[] = [];
    const frames = new FrameRecorder(
        'gnome-deliveries',
        'The delivery box, a hand-over, the rider on their terrorchick, and the seed pod.',
    );

    const self = () => scene.world.findPlayer(scene.username)!;
    const held = (key: string) => self().inventory.amount(gameId(key));
    const said = () => seen.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String(o.message));
    const moved = () => seen.filter(o => o.type === 'self.animation').map(o => Number(o.id));
    const where = () => [self().position.x, self().position.y, self().position.level];
    const deliveries = () => deliveriesOf(self());
    const carry = async (...keys: string[]) => {
        self().inventory.clear();
        keys.forEach(key => self().giveItem(gameId(key)));
        await time.advance(1);
        seen = [];
    };
    const choose = async (key: string, option: string, wait = 2) => {
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click(`item:${self().inventory.findIndex(gameId(key))}`, option);
        await time.advance(wait);
    };
    const talk = async (npc: Npc, choices: string[] = [], maxTicks = 200): Promise<string> => {
        await standBeside(scene, time, npc);
        await player.click(`npc:${npc.worldIndex}`, 'Talk-to');
        return talkThrough(player, time, choices, maxTicks);
    };
    const waitFor = async (what: string, done: () => boolean, most: number) => {
        for (let ticks = 0; ticks < most; ticks++) {
            if (done()) {
                return;
            }
            await time.advance(1);
        }
        throw new Error(`${what}: not within ${most} ticks`);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 7806 });
        scene.placePlayer({ at: { x: 2441, y: 3502, level: 1 }, skills: { cooking: 45, farming: 20 } });
        gianne = await scene.spawnNpc('rs:gianne_jnr', { x: 2439, y: 3502, level: 1 });
        klemfoodle = await scene.spawnNpc('rs:captain_klemfoodle', { x: 2970, y: 2973 });
        ({ player, time } = await scene.begin());
        const advance = time.advance.bind(time);
        time.advance = async (ticks?: number) => {
            const result = await advance(ticks);
            seen.push(...result.observations);
            return result;
        };
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        frames.finish();
        await scene?.destroy();
    });

    beforeEach(() => {
        seen = [];
    });

    /** Across his table from him, where a customer stands. */
    const talkToGianne = async (choices: string[] = []): Promise<string> => {
        self().teleport(new Position(2442, 3502, 1));
        await time.advance(3);
        await player.click(`npc:${gianne.worldIndex}`, 'Talk-to');
        return talkThrough(player, time, choices, 200);
    };

    it('are for those whom Aluft Gianne and Blurberry recommend', async () => {
        const told = await talkToGianne(['Yes, tell me more.', 'What are these free delivery tokens?', `I'm ready to take a job on now.`]);
        await frames.capture(player, 0, 'Gianne jnr. at his table with his telephones.');
        expect(told).toContain('We deliver gnome foods to customers all over Runescape.');
        expect(told).toContain(`I'll give you a free delivery token when you earn 12 credits.`);
        expect(told).toContain(`I'm afraid you don't have the required training for this job.`);
        expect(await talkToGianne()).toContain(`That's right - Good luck!`);
    }, 400_000);

    it('may be refused, for a wait', async () => {
        self().savedMetadata.gnomeTraining = TRAINED;
        const refused = await talkToGianne([
            `I think I'll warm up with an easy one.`,
            `I don't think I can complete this one.`,
            `Yes I'm sure.`,
        ]);
        expect(refused).toMatch(/ wants (a|some) /);
        expect(refused).toContain('Fine, your loss.');
        const only = await talkToGianne([`I think I'll wait for another easy one.`]);
        expect(only).toContain(`Since you've just refused an easy job, I only have a hard job available for you at the moment.`);
        expect(deliveries().order).toBeUndefined();
    }, 400_000);

    it('are taken with a box that knows whose they are, and a clock', async () => {
        const taken = await talkToGianne([`I'll give it a go.`, `Easy-peasy! I'm on the job.`]);
        expect(taken).toContain(`You'd better get started, you have a long way to go...`);
        expect(held('rs:aluft_aloft_box')).toBe(1);
        const order = deliveries().order!;
        expect(order.until - Date.now()).toBeGreaterThan(9 * MINUTE);

        Object.assign(order, { customer: 'rs:captain_klemfoodle', dish: 'rs:vegetable_batta', until: Date.now() + 5.9 * MINUTE });
        await time.advance(6);
        expect(said()).toContain('You have less than 6 minutes to deliver your current Aluft Aloft Delivery.');
        await choose('rs:aluft_aloft_box', 'Check');
        await frames.capture(player, 0, 'Customer, order and minutes, a line each.');
        const box = await talkThrough(player, time, ['Yes.'], 30);
        expect(box).toContain('Your current customer is: Captain Klemfoodle');
        expect(box).toContain('Your current order is: a vegetable batta');
        expect(box).toContain('You have about 5 minutes to make your delivery.');
        expect(box).toContain('Captain Klemfoodle is stationed on the eastern coast of Karamja.');
    }, 400_000);

    it('are handed to the customer, hand made, for a tip, credits and the XP of the dish', async () => {
        expect(await talk(klemfoodle)).toContain('You need a vegetable batta!');
        self().giveItem(gameId('rs:premade_veg_batta'));
        expect(await talk(klemfoodle)).toContain('Only hand made Gnome Cuisine is good enough for customers of Aluft Aloft.');
        await carry('rs:aluft_aloft_box', 'rs:vegetable_batta');
        const before = self().skills.cooking.exp;
        const thanks = await talk(klemfoodle);
        expect(thanks).toContain('You hand over your delivery of a vegetable batta to Captain Klemfoodle');
        expect(thanks).toContain('Very good, very good. Its good to taste real gnomish flavours.');
        expect(thanks).toMatch(/You are given .* as a tip\./);
        expect(thanks).toContain('You have 3 credits towards your free delivery token.');
        expect(moved()).toContain(4540);
        expect([held('rs:vegetable_batta'), held('rs:aluft_aloft_box')]).toEqual([0, 0]);
        expect(self().inventory.items.filter(Boolean)).toHaveLength(1);
        expect(self().skills.cooking.exp - before).toBe(VEGETABLE_BATTA_XP);
        expect(deliveries().order).toBeUndefined();
        expect(await talk(klemfoodle, [`I'll leave you to it.`])).toContain('Welcome to Gnome Air!');
    }, 600_000);

    it('are over when their time is up', async () => {
        await carry('rs:vegetable_batta');
        deliveries().refusedUntil = {};
        await talkToGianne([HARD, `Easy-peasy! I'm on the job.`]);
        deliveries().order!.until = Date.now() - 1;
        await time.advance(7);
        expect(await talkThrough(player, time, [], 20)).toContain('Your delivery is too late! Go back to Aluft jnr. to get another order.');
        expect([held('rs:aluft_aloft_box'), deliveries().order]).toEqual([0, undefined]);
    }, 300_000);

    it('earn a token, which has a rider bring food, a piece for every twelve credits', async () => {
        await carry();
        deliveries().credits = 27;
        expect(await talkToGianne(['Yes, please.'])).toContain('If you activate your token, a delivery rider will arrive');
        expect(held('rs:reward_token:9474')).toBe(1);
        self().teleport(new Position(3222, 3222, 0));
        await time.advance(3);
        await choose('rs:reward_token:9474', 'Check');
        expect(await talkThrough(player, time, [], 20)).toContain('You can currently order 2 items.');
        await choose('rs:reward_token:9474', 'Activate');
        expect(said()).toContain('You have made your order, please be patient while the gnome finds you.');
        const food = () => self().inventory.items.filter(item => item).length;
        await waitFor('the food', () => food() === 2, 60);
        await frames.capture(player, 1, 'The rider beside the player, handing over a box.');
        expect(deliveries().credits).toBe(3);
        await waitFor('the rider to go', () => !scene.world.npcList.some(npc => npc?.key === 'rs:mounted_terrorchick_gnome'), 12);
    }, 400_000);

    it('tip seed pods too, whose roots pull one back to the king for five Farming levels', async () => {
        await carry('rs:grand_seed_pod');
        await choose('rs:grand_seed_pod', 'Squash', 3);
        await frames.capture(player, 0, 'The roots about the player.');
        await time.advance(3);
        expect(moved()).toEqual(expect.arrayContaining([4544]));
        expect([where(), self().skills.farming.level, held('rs:grand_seed_pod')]).toEqual([[2465, 3495, 0], 15, 0]);
    }, 200_000);

    it('and let go of one three ticks after they come up again, not before', async () => {
        await carry('rs:grand_seed_pod');
        self().teleport(new Position(3222, 3222, 0));
        await time.advance(3);
        const journal = keepJournal(self());
        await choose('rs:grand_seed_pod', 'Squash', 0);
        const up = () => journal.find(({ what, detail }) => what === 'gesture' && detail === ROOTS_GIVE_BACK);
        await waitFor('the roots by the king', () => !!up(), 12);
        const holds: boolean[] = [];
        for (let tick = 0; tick < 4; tick++) {
            holds.push(self().delayManager.isDelayed());
            await time.advance(1);
        }
        // OSRS 2950 t5 to t13, and 28 more
        expect(holds).toEqual([true, true, true, false]);
        const gestures = journal.filter(({ what }) => what === 'gesture').map(({ tick, detail }) => [tick - up()!.tick, detail]);
        expect(gestures).toEqual([
            [-5, 4544],
            [-1, -1],
            [0, ROOTS_GIVE_BACK],
            [3, -1],
        ]);
        // Shut in from the third tick after the squash until two after they come up, and never left out of the picture
        const shown = journal.filter(({ what }) => what === 'picture').map(({ tick, detail }) => [tick - up()!.tick, detail]);
        expect([shown, self().unseen]).toEqual([
            [
                [-2, 'out'],
                [2, 'in'],
            ],
            false,
        ]);
    }, 200_000);

    it('or whose burst brings a pilot, but not indoors', async () => {
        await carry('rs:grand_seed_pod');
        await choose('rs:grand_seed_pod', 'Launch', 3);
        expect(held('rs:grand_seed_pod')).toBe(1);
        self().teleport(new Position(3222, 3222, 0));
        await time.advance(3);
        const before = self().skills.farming.exp;
        await choose('rs:grand_seed_pod', 'Launch', 3);
        await frames.capture(player, 0, 'The pod bursts high over the player.');
        await waitFor('the pilot', () => self().position.level === 3, 80);
        expect(said()).toEqual(
            expect.arrayContaining([
                'The seed pod is released high into the air and the pod bursts in a pyrotechnic',
                'like display.',
                'A pilot will be with you shortly.',
                'Your glider has arrived.',
            ]),
        );
        expect([where(), self().skills.farming.exp - before]).toEqual([[2465, 3501, 3], 100]);
    }, 300_000);

    it('have rider and pilot land where there is a way to the player, and not behind the castle wall', () => {
        // West of the wall about Lumbridge Castle's yard, whose far side is five tiles off: a pilot who landed there stood and shouted till he gave up
        const player = self();
        player.teleport(new Position(3222, 3222, 0));
        const landings = Array.from({ length: 400 }, () => freeTileAround(player, player.position, 2, 5)!);
        const seen = new Set(landings.map(({ x, y }) => `${x},${y}`));
        expect(['3227,3222', '3227,3223', '3227,3224'].filter(tile => seen.has(tile))).toEqual([]);
        expect(seen.size).toBeGreaterThan(30);
        for (const { x, y } of landings) {
            const off = Math.max(Math.abs(x - 3222), Math.abs(y - 3222));
            expect(off >= 2 && off <= 5).toBe(true);
        }
    });
});
