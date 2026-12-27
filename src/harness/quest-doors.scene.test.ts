import { soundId } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';
import { SentToPlayer } from './util/sent';

type Spot = [x: number, y: number, level?: number];

/** Shut, to whoever has not begun the quest: the door, where they stand, and the line in the chat. */
const SHUT: [name: string, door: number, at: Spot, from: Spot, line: string][] = [
    ["the Witch's House", 2861, [2900, 3473], [2899, 3473], 'The door is locked.'],
    ["Nulodion's", 3, [3015, 3453], [3014, 3453], 'The door is locked.'],
    ["the equipment room of Burthorpe's castle", 3743, [2894, 3566], [2894, 3565], 'The door is locked.'],
    ["Khazard's stronghold", 2184, [2502, 3250], [2502, 3249], 'The door is locked from the inside.'],
    ['the mansion in Ardougne', 2706, [2635, 3321], [2635, 3320], 'This door is securely locked.'],
    ["Lucien's house in Varrock", 102, [3176, 3481], [3176, 3482], "The door won't open. No one seems to be in."],
    ["the kitchen beside Scarface Pete's", 2628, [2788, 3189], [2788, 3188], 'This door seems to be locked...'],
    ['the mining camp', 2673, [3273, 3029], [3274, 3029], 'This gate needs a key in order to be opened.'],
    ["the gardener's shed", 5174, [3548, 3565], [3547, 3565], 'The door is locked.'],
];

/** The same, where a box opens, of the player's own words, somebody's by the door, or the door's. */
const ANSWERED: [name: string, door: number, at: Spot, from: Spot, npc: [string, Spot] | null, text: string][] = [
    ["Harold's room", 3747, [2906, 3543, 1], [2905, 3543, 1], null, "I'd better not go into someone's bedroom without a reason!"],
    ["Guidor's room", 2032, [3282, 3382], [3281, 3382], null, "That's someone's bedroom."],
    ['the enclosure by West Ardougne', 166, [2594, 3362], [2593, 3362], null, 'This is a restricted area.'],
    ['Burgh de Rott', 12816, [3485, 3244], [3485, 3246], null, "The gate has been locked. Clearly the townspeople don't want visitors."],
    ["Hemenster's contest", 47, [2642, 3442], [2643, 3442], ['rs:morris', [2644, 3441]], 'Competition pass please.'],
    ["Scarface Pete's mansion", 2627, [2774, 3187], [2774, 3186], ['rs:garv', [2775, 3189]], "Oi! Where do you think you're going pal?"],
    ["the Black Arm's house", 2626, [2811, 3170], [2810, 3170], ['rs:grubor', [2812, 3170]], 'Yes? What do you want?'],
    ["the Heroes' Guild", 2624, [2902, 3510], [2903, 3510], ['rs:achietties', [2904, 3511]], "Greetings. Welcome to the Heroes' Guild."],
    ["the Legends' Guild", 2391, [2728, 3349], [2728, 3347], ['rs:legends_guard', [2726, 3347]], 'how can I help you?'],
];

/**
 * The doors of quests nobody has built yet, as a player finds them: shut, with the game's words for it, and not "Nothing interesting
 * happens."; and those that were never shut to anybody.
 */
describe('a door that a quest opens', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let chat: Conversation;
    let sent: SentToPlayer;
    const self = () => scene.world.findPlayer(scene.username)!;
    const at = (): number[] => [self().position.x, self().position.y, self().position.level];
    const stand = async ([x, y, level = 0]: Spot): Promise<void> => {
        self().interfaceState.closeAllSlots();
        self().teleport(new Position(x, y, level));
        await time.advance(5);
        sent.sounds.length = 0;
    };
    /** Clicks it, and gives the lines told until the player has stood still for a while, or a box is open. */
    const click = async (door: number, [x, y]: Spot, option = 'Open', ticks = 9): Promise<string[]> => {
        await clickInView(player, time, `object:${door}@${x},${y}`, option);
        const lines: string[] = [];
        for (let tick = 0; tick < ticks && !(await chat.text()).length; tick++) {
            for (const { type, message } of (await time.advance(1)).observations) {
                if (type === 'message.ReceiveChatboxMessage') {
                    lines.push(String(message));
                }
            }
        }
        return lines;
    };
    const boxText = async (): Promise<string> => (await chat.text()).join(' ').replace(/<br>/g, ' ');
    const standsAt = async (x: number, y: number): Promise<number[]> =>
        (await player.look(8)).entities
            .filter(({ type, at: tile }) => type === 'object' && tile.x === x && tile.y === y)
            .map(({ id }) => id!);
    const heard = (name: string): boolean => sent.sounds.some(({ id }) => id === soundId(`rs:sound/${name}`));

    beforeAll(async () => {
        scene = await Scene.create({ seed: 179 });
        for (const [, , , , npc] of ANSWERED) {
            if (npc) {
                const [x, y] = npc[1];
                await scene.spawnNpc(npc[0], { x, y });
            }
        }
        await scene.spawnNpc('rs:tenzing', { x: 2821, y: 3555 });
        scene.placePlayer({ at: { x: 2899, y: 3473 } });
        ({ player, time } = await scene.begin());
        chat = new Conversation(player, time);
        sent = new SentToPlayer(self(), scene.world);
        await time.advance(2);
    }, 240_000);
    afterAll(() => scene.destroy());

    it.each(SHUT)('says that %s is shut', async (_, door, where, from, line) => {
        await stand(from);
        expect(await click(door, where)).toEqual([line]);
    });

    it.each(ANSWERED)('has an answer at %s', async (_, door, where, from, _npc, text) => {
        await stand(from);
        const lines = await click(door, where);
        expect(lines).not.toContain('Nothing interesting happens.');
        expect(await boxText()).toContain(text);
    });

    it('is knocked at, where Tenzing lives, and lets out whoever is in', async () => {
        await stand([2824, 3555]);
        await click(3745, [2822, 3555]);
        expect(heard('knock_knock')).toBe(true);
        expect(await boxText()).toContain('You knock on the door.');
        await chat.click('Click here to continue');
        await chat.until('No milk today! Thank you!');

        await stand([2822, 3556]);
        await click(3745, [2822, 3555]);
        expect(at()).toEqual([2823, 3555, 0]);
        expect(heard('door_open')).toBe(true);
    });

    it('throws back whoever comes to the gate of fear without the pendant', async () => {
        await stand([2662, 9812]);
        expect(await click(94, [2662, 9815])).toEqual(['As you reach to open the door a great terror overcomes you!']);
        expect(at()).toEqual([2662, 9813, 0]);
    });

    it.each([
        ["Fenkenstrain's castle", [5183, 3548, 3535], [5187, 3548, 3536], [3548, 3533], 'nicedoor_open', 'nicedoor_close'],
        ['the outpost', [10262, 2433, 3348], [10263, 2434, 3348], [2432, 3348], 'door_open', 'door_close'],
    ] as [string, number[], number[], Spot, string, string][])('stands open to everybody at %s, and can be shut', async (...door) => {
        const [, [shutId, shutX, shutY], [openId, openX, openY], from, opens, shuts] = door;
        await stand(from);
        await click(shutId, [shutX, shutY]);
        expect(await standsAt(openX, openY)).toContain(openId);
        expect(await standsAt(shutX, shutY)).not.toContain(shutId);
        expect(heard(opens)).toBe(true);
        sent.sounds.length = 0;
        await click(openId, [openX, openY], 'Close');
        expect(await standsAt(shutX, shutY)).toContain(shutId);
        expect(heard(shuts)).toBe(true);
    });

    it.each([
        ['under the zoo', 1586, [2575, 9631], [2574, 9631], [2576, 9631, 0], 'coffin_open'],
        ['under Edgeville', 3209, [3094, 9896], [3095, 9896], [3093, 9896, 0], 'scrape'],
    ] as [string, number, Spot, Spot, number[], string][])(
        'is a wall that turns for anybody, %s',
        async (_, wall, where, from, to, sound) => {
            await stand(from);
            await click(wall, where, 'Push');
            expect(at()).toEqual(to);
            expect(heard(sound)).toBe(true);
        },
    );

    it("leads into Fenkenstrain's castle, up its stairs and down, and to its books", async () => {
        await stand([3559, 3550]);
        await click(5206, [3559, 3551], 'Climb-up');
        expect(at()).toEqual([3559, 3554, 1]);
        await stand([3538, 3554, 1]);
        await click(5207, [3537, 3552], 'Climb-down');
        expect(at()).toEqual([3537, 3549, 0]);
        await stand([3541, 3553]);
        expect(await click(5166, [3541, 3551], 'Search')).toEqual(['It is a bookcase full of books.']);
    });

    it("tells what the gates of the Legends' Guild are made of", async () => {
        await stand([2728, 3347]);
        expect(await click(2391, [2728, 3349], 'Search')).toEqual(['These gates seem to be made of pure mithril!']);
    });
});
