import type { Player } from '@engine/world/actor/player/player';
import { areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { hitpointsOf, maxHitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { isFree } from '@plugins/combat/core/squares';
import { activePrayers } from '@plugins/combat/prayer/prayers';
import { PLAIN_RINGS, RINGS } from '@plugins/minigames/duel-arena/arenas';
import { openBankInterface } from '@plugins/objects/bank/bank.plugin';
import type { PlayerChannel } from './player';
import { placeBystander } from './util/bystander';
import {
    AXE,
    BIND,
    BRONZE_ARROW,
    CLICK_TICKS,
    COINS,
    CONFIRM_SCREEN,
    DAGGER_TAB,
    DRAGON_DAGGER,
    EARTH_RUNE,
    FIGHTER,
    LOBSTER,
    NATURE_RUNE,
    PRAYER_TAB,
    RULES_SCREEN,
    RULES_VARP,
    RUNE_HELM,
    RUNE_KITESHIELD,
    RUNE_SCIMITAR,
    SCOREBOARD_SCREEN,
    SHORTBOW,
    SPECIAL_BUTTON,
    SPELLBOOK,
    THICK_SKIN,
    VICTORY_SCREEN,
    WATER_RUNE,
    duellists,
    widget,
} from './util/duellists';

/**
 * The Duel Arena as its two duellists see it, row by row of what must be so there in 2006 (Jagex's manual, 1956, archived 2 November
 * 2006, and films of 2005 and 2006). The numbers are that list's; what is expected is its words and not our code's, and the bits of the
 * rules are those the 435's own screen draws its ticks and crosses by. Every row of a duel is judged, whatever came of those before it.
 */
const BANNER = ['3', '2', '1', 'FIGHT!'];

/** The words on the first screen, the child each stands in, and the bit of varp 286 its tick is drawn by. */
const ELEVEN_RULES: [words: string, child: number, bit: number][] = [
    ['No Forfeit', 124, 0],
    ['No Movement', 132, 1],
    ['No Ranged', 126, 4],
    ['No Melee', 127, 5],
    ['No Magic', 125, 6],
    ['No Drinks', 129, 7],
    ['No Food', 130, 8],
    ['No Prayer', 131, 9],
    ['Obstacles', 154, 10],
    ['Fun Weapons', 156, 12],
    ['No Sp. Atk', 159, 13],
];

/** The places something is worn, by the child of each, and the bit its cross is drawn by. */
const SLOTS = {
    head: [200, 14],
    back: [201, 15],
    neck: [202, 16],
    main_hand: [204, 17],
    torso: [205, 18],
    off_hand: [206, 19],
    legs: [207, 21],
    hands: [210, 23],
    feet: [209, 24],
    ring: [208, 26],
    quiver: [203, 27],
} as const;
type Slot = keyof typeof SLOTS;
const slotsOf = Object.keys(SLOTS) as Slot[];

const NO_FORFEIT = 144;
const NO_MOVEMENT = 145;
const NO_DRINKS = 151;
const NO_PRAYER = 153;
const NO_SPECIALS = 158;
const ACCEPT = { [RULES_SCREEN]: 103, [CONFIRM_SCREEN]: 143 };
const DECLINE = { [RULES_SCREEN]: 105, [CONFIRM_SCREEN]: 144 };
const STATUS = { [RULES_SCREEN]: 113, [CONFIRM_SCREEN]: 133 };
const CLAIM = 92;

const STRENGTH_POTION = 113;
const BEER = 1917;
const RUNE_HALBERD = 3202;
const GRANITE_MAUL = 4153;
const RUNE_2H_SWORD = 1319;
const WORN: Record<Slot, number> = {
    head: RUNE_HELM,
    back: 1019,
    neck: 1731,
    main_hand: DRAGON_DAGGER,
    torso: 1127,
    off_hand: RUNE_KITESHIELD,
    legs: 1079,
    hands: 1059,
    feet: 1061,
    ring: 2550,
    quiver: BRONZE_ARROW,
};

/** Where those who tend the hurt stand, A'abla, Sabreen and Tafani: the hospital is around them. */
const NURSES = [
    [3362, 3273],
    [3368, 3278],
    [3373, 3272],
];
const TRAPDOOR = 3203;
const SCOREBOARD = { id: 3192, x: 3319, y: 3227 };

/** Notes each row that is not as the list has it, so that one does not hide the next. */
const rows = () => {
    const wrong: string[] = [];
    return {
        row: (number: string, what: string, seen: unknown, wanted: unknown): void => {
            try {
                expect(seen).toEqual(wanted);
            } catch {
                wrong.push(`${number}, ${what}: ${JSON.stringify(seen)}, and not ${JSON.stringify(wanted)}`);
            }
        },
        judged: (): void => expect(wrong).toEqual([]),
    };
};

describe('the Duel Arena as its duellists see it', () => {
    const d = duellists();
    const {
        one,
        two,
        begin,
        held,
        chat,
        screenOf,
        click,
        textOf,
        texts,
        open,
        pick,
        seen,
        optionsOn,
        challenge,
        agree,
        bringTogether,
        fightOut,
        enterWith,
    } = d;

    const axeOf = async (channel: PlayerChannel): Promise<unknown> => (await channel.look(0)).interfaces.walkable;
    const varpOf = async (channel: PlayerChannel): Promise<number> => (await channel.varp(RULES_VARP)).value;
    const worn = (player: Player, slot: Slot): number | undefined => player.getEquippedItem(slot)?.itemId;
    const inRing = (player: Player): boolean => RINGS.some(ring => areaContains(ring, player.position));
    const screens = async (): Promise<(number | null)[]> => [await screenOf(d.first), await screenOf(d.second)];
    const statuses = async (screen: typeof RULES_SCREEN | typeof CONFIRM_SCREEN): Promise<(string | null)[]> => [
        await textOf(d.first, screen, STATUS[screen]),
        await textOf(d.second, screen, STATUS[screen]),
    ];
    /** Somewhere to stand as near to a tile as can be. */
    const near = (x: number, y: number): Position => {
        for (let far = 0; far < 5; far++) {
            for (let dx = -far; dx <= far; dx++) {
                for (let dy = -far; dy <= far; dy++) {
                    const tile = new Position(x + dx, y + dy, 0);
                    if (isFree(one(), tile)) {
                        return tile;
                    }
                }
            }
        }
        throw new Error(`Nowhere to stand by ${x},${y}`);
    };
    const put = async (player: Player, x: number, y: number): Promise<void> => {
        player.teleport(near(x, y));
        await d.time.advance(3);
    };
    const together = async (): Promise<void> => {
        one().teleport(new Position(3365, 3275, 0));
        two().teleport(new Position(3366, 3275, 0));
        await d.time.advance(3);
    };
    const byTheNurses = ({ position: { x, y } }: Player): boolean =>
        NURSES.some(([nx, ny]) => Math.max(Math.abs(nx - x), Math.abs(ny - y)) <= 8);

    afterEach(async () => {
        await d.scene.destroy();
    });

    it('1: a battle axe on every walkway over the six arenas, and none away from them', async () => {
        await begin(561, {}, {});
        const { row, judged } = rows();
        const [left, right] = [PLAIN_RINGS[0], PLAIN_RINGS[1]];
        // Between the two columns of arenas and between the three rows of them, and round the outside
        const middle = Math.floor((left.x + left.w + right.x) / 2);
        const walkways: [number, number][] = [
            [middle, 3213],
            [middle, 3232],
            [middle, 3251],
            [3345, 3223],
            [3345, 3242],
            [3376, 3223],
            [3376, 3242],
            [3345, 3261],
            [3376, 3261],
        ];
        for (const [x, y] of walkways) {
            await put(one(), x, y);
            expect(inRing(one())).toBe(false);
            row('1', `the axe at ${one().position.x},${one().position.y}`, await axeOf(d.first), AXE);
        }
        // Al Kharid's palace, its mine, and Varrock
        for (const [x, y] of [
            [3293, 3180],
            [3300, 3295],
            [3212, 3424],
        ]) {
            await put(one(), x, y);
            row('1', `no axe at ${x},${y}`, (await axeOf(d.first)) === AXE, false);
        }
        judged();
    }, 400_000);

    it('2 to 6, 8 and 10: the challenge, the screens for both, each rule and each place, who waits, and who declines', async () => {
        await begin(562, { inventory: [LOBSTER] }, { inventory: [LOBSTER] });
        const { row, judged } = rows();
        const offers = async (): Promise<void> => {
            await d.first.click((await seen(d.first, d.scene.secondUsername)).ref, 'Challenge');
            await d.time.advance(CLICK_TICKS);
        };
        const wished = async (): Promise<string[]> =>
            (await d.second.look(1)).chat.map(({ name, text }) => `${name ?? ''} ${text}`).filter(line => line.includes('duel with you'));

        openBankInterface({ player: two() } as Parameters<typeof openBankInterface>[0]);
        await d.time.advance(2);
        await offers();
        row('4', 'one with a bank open', (await chat(d.first)).at(-1), 'Other player is busy at the moment.');
        row('4', 'and they hear nothing of it', await wished(), []);
        two().interfaceState.closeAllSlots();
        await d.time.advance(2);

        row('2', 'the option', await optionsOn(d.first, d.scene.secondUsername), expect.arrayContaining(['Challenge']));
        await offers();
        row('2', 'what the challenger is told', (await chat(d.first)).at(-1), 'Sending duel offer...');
        row('2', 'what the other is told', await wished(), [`${one().displayName} wishes to duel with you.`]);
        row('3', 'no screen for either yet', await screens(), [null, null]);
        await d.second.click((await seen(d.second, d.scene.username)).ref, 'Challenge');
        await d.time.advance(CLICK_TICKS);
        row('3', 'the screen for both', await screens(), [RULES_SCREEN, RULES_SCREEN]);
        await d.first.screenshot('.harness/duel-seen-rules.png');

        const shown = await texts(d.first, RULES_SCREEN);
        for (const [words, child, bit] of ELEVEN_RULES) {
            row('5', `${words} on the screen`, shown.includes(words), true);
            await click(d.first, RULES_SCREEN, child);
            row('5', `${words} ticked for both`, [await varpOf(d.first), await varpOf(d.second)], [1 << bit, 1 << bit]);
            await click(d.second, RULES_SCREEN, child);
            row('5', `${words} and off again, by the other`, [await varpOf(d.first), await varpOf(d.second)], [0, 0]);
        }
        for (const slot of slotsOf) {
            const [child, bit] = SLOTS[slot];
            await click(d.first, RULES_SCREEN, child);
            row('6', `the ${slot} crossed out for both`, [await varpOf(d.first), await varpOf(d.second)], [1 << bit, 1 << bit]);
            await click(d.second, RULES_SCREEN, child);
            row('6', `the ${slot} and allowed again`, [await varpOf(d.first), await varpOf(d.second)], [0, 0]);
        }

        for (const screen of [RULES_SCREEN, CONFIRM_SCREEN] as const) {
            await click(d.first, screen, ACCEPT[screen]);
            row('8', `who waits on ${screen}`, await statuses(screen), ['Waiting for other player...', 'Other player has accepted.']);
            if (screen === RULES_SCREEN) {
                await click(d.second, screen, ACCEPT[screen]);
                row('9', 'the second box for both', await screens(), [CONFIRM_SCREEN, CONFIRM_SCREEN]);
            }
        }
        const declined = 'Other player declined stake and duel options.';
        await click(d.second, CONFIRM_SCREEN, DECLINE[CONFIRM_SCREEN]);
        row('10', 'the second box shut', await screens(), [null, null]);
        row('10', 'the other is told', (await chat(d.first)).filter(line => line === declined).length, 1);
        row('10', 'the one who declined is not', (await chat(d.second)).includes(declined), false);

        await challenge();
        await pick(d.first, 0, 'Stake 1');
        await click(d.first, RULES_SCREEN, DECLINE[RULES_SCREEN]);
        row('10', 'the first box shut', await screens(), [null, null]);
        row('10', 'the other is told of it', (await chat(d.second)).filter(line => line === declined).length, 1);
        row('10', 'each has their own', [held(one()), held(two())], [{ [LOBSTER]: 1 }, { [LOBSTER]: 1 }]);
        judged();
    }, 600_000);

    it('6, 9, 11 to 13 and 15 to 19: from the second box through the countdown to the end', async () => {
        const inventory = [STRENGTH_POTION, BEER];
        const equipment = { ...WORN, quiver: { itemId: BRONZE_ARROW, amount: 50 } };
        await begin(563, { inventory, equipment }, { inventory, equipment });
        const { row, judged } = rows();
        const [mine, theirs] = [one(), two()];
        const taken: Slot[] = ['head', 'neck', 'torso', 'hands', 'ring', 'quiver'];
        await challenge();
        for (const rule of [NO_MOVEMENT, NO_DRINKS, NO_PRAYER, NO_SPECIALS]) {
            await click(d.first, RULES_SCREEN, rule);
        }
        for (const slot of taken) {
            await click(d.second, RULES_SCREEN, SLOTS[slot][0]);
        }
        await click(d.first, RULES_SCREEN, ACCEPT[RULES_SCREEN]);
        await click(d.second, RULES_SCREEN, ACCEPT[RULES_SCREEN]);
        const list = await texts(d.first, CONFIRM_SCREEN);
        row('9', 'both read the same', [...(await texts(d.second, CONFIRM_SCREEN))].sort(), [...list].sort());
        for (const line of ['not move', 'drinks', 'prayer', 'special attacks', 'worn items']) {
            row(
                '9',
                `the second box says of "${line}"`,
                list.some(text => text.includes(line)),
                true,
            );
        }
        await d.first.screenshot('.harness/duel-seen-sure.png');

        const spoken: Record<string, [tick: number, words: string][]> = { mine: [], theirs: [] };
        let tick = 0;
        for (const [name, player] of [
            ['mine', mine],
            ['theirs', theirs],
        ] as const) {
            const say = player.overhead.bind(player);
            jest.spyOn(player, 'overhead').mockImplementation(words => {
                spoken[name].push([tick, words]);
                say(words);
            });
        }
        const arrows = [mine, theirs].map(player => jest.spyOn(player.outgoingPackets, 'showPlayerHintIcon'));
        const arrowsGone = [mine, theirs].map(player => jest.spyOn(player.outgoingPackets, 'hideHintIcon'));
        await d.first.click(widget(CONFIRM_SCREEN, ACCEPT[CONFIRM_SCREEN]));
        await d.second.click(widget(CONFIRM_SCREEN, ACCEPT[CONFIRM_SCREEN]));
        let early: string[] = [];
        for (; tick < 12 && !spoken.mine.some(([, words]) => words === 'FIGHT!'); tick++) {
            await d.time.advance(1);
            await d.first.screenshot(`.harness/duel-seen-count-${tick}.png`);
            if (spoken.mine.at(-1)?.[1] === '3' && early.length === 0) {
                await d.first.click((await seen(d.first, d.scene.secondUsername)).ref, 'Fight');
                early = ['clicked'];
            }
        }
        await d.time.advance(1);
        await d.first.screenshot('.harness/duel-seen-fight.png');
        const said = await chat(d.first);
        row(
            '9',
            'both are told',
            [said, await chat(d.second)].every(lines => lines.includes('Accepted stake and duel options.')),
            true,
        );
        row('11', 'both in one arena', RINGS.filter(ring => [mine, theirs].every(player => areaContains(ring, player.position))).length, 1);
        for (const name of ['mine', 'theirs']) {
            const words = spoken[name];
            row(
                '11',
                `over ${name}`,
                words.map(([, each]) => each),
                BANNER,
            );
            row('11', `each by itself over ${name}`, new Set(words.map(([at]) => at)).size, BANNER.length);
        }
        row('12', 'an early blow', said.filter(line => line === 'The duel has not started yet!').length, 1);
        row('12', 'and nobody hurt by it', hitpointsOf(theirs), maxHitpointsOf(theirs));
        row(
            '13',
            'an arrow over the other',
            arrows.map(arrow => arrow.mock.calls),
            [[[theirs]], [[mine]]],
        );

        for (const player of [mine, theirs]) {
            for (const slot of slotsOf) {
                row('6', `the ${slot} in the fight`, worn(player, slot), taken.includes(slot) ? undefined : WORN[slot]);
            }
            const back = Object.fromEntries(taken.map(slot => [WORN[slot], slot === 'quiver' ? 50 : 1]));
            row('6', 'what was taken off is in the pack', held(player), { [STRENGTH_POTION]: 1, [BEER]: 1, ...back });
        }

        await d.first.openTab(5);
        await d.time.advance(1);
        await d.first.click(widget(PRAYER_TAB, THICK_SKIN));
        await d.time.advance(2);
        row('15', 'praying', (await chat(d.first)).at(-1), 'Use of prayer has been turned off for this duel.');
        row('15', 'no prayer', activePrayers(mine), []);
        await d.first.openTab(3);
        await d.time.advance(1);
        for (const [slot, drink] of [
            [0, 'a potion'],
            [1, 'a beer'],
        ] as const) {
            await d.first.click(`item:${slot}`, 'Drink');
            await d.time.advance(2);
            row('16', drink, (await chat(d.first)).at(-1), 'Use of potions has been turned off for this duel.');
        }
        row('16', 'both still full', [held(mine)[STRENGTH_POTION], held(mine)[BEER]], [1, 1]);
        await d.first.openTab(0);
        await d.time.advance(1);
        await d.first.click(widget(DAGGER_TAB, SPECIAL_BUTTON));
        await d.time.advance(2);
        row('17', 'a special attack', (await chat(d.first)).at(-1), 'Use of special attacks has been turned off for this duel.');

        setHitpoints(theirs, 1);
        await d.first.click((await seen(d.first, d.scene.secondUsername)).ref, 'Fight');
        await fightOut(theirs);
        row(
            '13',
            'and the arrow gone',
            arrowsGone.map(gone => gone.mock.calls.length > 0),
            [true, true],
        );
        row('18', 'the winner is told', (await chat(d.first)).includes(`Well done! You have defeated ${theirs.displayName}!`), true);
        judged();
    }, 600_000);

    it.each([
        ['the right hand', 'main_hand', RUNE_HALBERD, RUNE_SCIMITAR, undefined, RUNE_KITESHIELD],
        ['the left hand', 'off_hand', GRANITE_MAUL, RUNE_2H_SWORD, undefined, undefined],
    ] as const)(
        '7: %s forbidden forbids what takes two',
        async (_, slot, first, second, theirWeapon, theirShield) => {
            const shield = theirShield ? { off_hand: theirShield } : {};
            const fits = { attack: 99, strength: 99, defence: 40, hitpoints: 99, ranged: 60 };
            await begin(
                slot === 'main_hand' ? 564 : 565,
                { equipment: { main_hand: first }, inventory: [SHORTBOW], skills: fits },
                { equipment: { main_hand: second, ...shield }, inventory: [RUNE_HALBERD], skills: fits },
            );
            const { row, judged } = rows();
            const [mine, theirs] = [one(), two()];
            await enterWith([SLOTS[slot][0]]);
            row('7', 'the two-hander taken off', [worn(mine, 'main_hand'), held(mine)[first]], [undefined, 1]);
            row('7', "the other's weapon", [worn(theirs, 'main_hand'), held(theirs)[second]], [theirWeapon, 1]);
            row('7', 'and the shield beside it', worn(theirs, 'off_hand'), theirShield);
            // Nor can one be taken up in the fight: a bow, the two-hander, a halberd
            for (const [channel, player, item] of [
                [d.first, mine, SHORTBOW],
                [d.first, mine, first],
                [d.second, theirs, RUNE_HALBERD],
            ] as const) {
                await channel.click(`item:${player.inventory.findIndex(item)}`, 'Wield');
                await d.time.advance(2);
                row('7', `${item} taken up in the fight`, [worn(player, 'main_hand'), held(player)[item]], [undefined, 1]);
            }
            judged();
        },
        400_000,
    );

    it('14, 18 and 19: nobody but the opponent; what the winner gets, and all the loser loses', async () => {
        const runes = [WATER_RUNE, EARTH_RUNE, NATURE_RUNE].map(itemId => ({ itemId, amount: 40 }));
        await begin(
            566,
            {
                skills: { ...FIGHTER, magic: 25 },
                equipment: { main_hand: RUNE_SCIMITAR },
                inventory: [{ itemId: COINS, amount: 1000 }, ...runes],
            },
            {
                skills: { ...FIGHTER, defence: 40 },
                equipment: { head: RUNE_HELM, off_hand: RUNE_KITESHIELD, ring: WORN.ring },
                inventory: [{ itemId: COINS, amount: 700 }, RUNE_SCIMITAR, LOBSTER, DRAGON_DAGGER],
            },
        );
        const { row, judged } = rows();
        const [mine, theirs] = [one(), two()];
        await challenge();
        await pick(d.first, 0, 'Stake All');
        await pick(d.second, 0, 'Stake 100');
        await pick(d.second, 1, 'Stake 1');
        await agree();
        await d.time.advance(6);
        await bringTogether();

        const { player: other, leave } = await placeBystander(
            d.scene.world,
            'bystander',
            new Position(mine.position.x - 1, mine.position.y, 0),
        );
        await d.time.advance(3);
        const refused = 'You can only attack your opponent!';
        await d.first.click((await seen(d.first, 'bystander')).ref, 'Fight');
        await d.time.advance(3);
        row('14', 'a blow at another', (await chat(d.first)).at(-1), refused);
        await d.first.openTab(6);
        await d.time.advance(1);
        await d.first.click(widget(SPELLBOOK, BIND));
        await d.first.click((await seen(d.first, 'bystander')).ref, 'Cast');
        await d.time.advance(4);
        row('14', 'a spell at another', (await chat(d.first)).filter(line => line === refused).length, 2);
        row('14', 'and it costs nothing', held(mine)[NATURE_RUNE], 40);
        row('14', 'nobody hurt', hitpointsOf(other), maxHitpointsOf(other));
        leave();
        await d.time.advance(2);

        setHitpoints(mine, 40);
        theirs.skills.setLevel('strength', 50);
        setHitpoints(theirs, 1);
        await d.first.click((await seen(d.first, d.scene.secondUsername)).ref, 'Fight');
        await fightOut(theirs);
        await d.first.screenshot('.harness/duel-seen-won.png');
        await d.second.screenshot('.harness/duel-seen-lost.png');
        row('18', 'the words', (await chat(d.first)).includes(`Well done! You have defeated ${theirs.displayName}!`), true);
        row('19', 'the words', (await chat(d.second)).includes('Oh dear, you are dead!'), true);
        for (const player of [mine, theirs]) {
            row('19', 'in the hospital', [inRing(player), byTheNurses(player)], [false, true]);
            row('19', 'healed', hitpointsOf(player), maxHitpointsOf(player));
        }
        row('19', 'and strong again', theirs.skills.strength.level, 99);
        await click(d.first, VICTORY_SCREEN, CLAIM);
        const spent = { [WATER_RUNE]: 40, [EARTH_RUNE]: 40, [NATURE_RUNE]: 40 };
        row('18', "the loser's stake is the winner's", held(mine), { [COINS]: 1100, [RUNE_SCIMITAR]: 1, ...spent });
        row('19', 'the loser keeps the rest', held(theirs), { [COINS]: 600, [LOBSTER]: 1, [DRAGON_DAGGER]: 1 });
        row(
            '19',
            'and what they wear',
            (['head', 'off_hand', 'ring'] as const).map(slot => worn(theirs, slot)),
            [RUNE_HELM, RUNE_KITESHIELD, WORN.ring],
        );
        judged();
    }, 600_000);

    it('20: giving up, no giving up, and the board with both duels', async () => {
        await begin(567, { equipment: { main_hand: RUNE_SCIMITAR } }, { inventory: [LOBSTER] });
        const { row, judged } = rows();
        const [mine, theirs] = [one(), two()];
        const triesToLeave = async (): Promise<void> => {
            const { entities } = await d.second.look(40);
            const { x, y } = theirs.position;
            const away = ({ at }: { at: { x: number; y: number } }): number => Math.max(Math.abs(at.x - x), Math.abs(at.y - y));
            const [door] = entities.filter(({ type, id }) => type === 'object' && id === TRAPDOOR).sort((a, b) => away(a) - away(b));
            const beside = near(door.at.x + (door.at.x < x ? 1 : -1), door.at.y);
            await d.second.walkTo(beside.x, beside.y);
            await d.time.advance(30);
            await d.second.click(door.ref, 'Forfeit');
            await d.time.advance(CLICK_TICKS);
        };
        await challenge();
        await pick(d.second, 0, 'Stake 1');
        await agree();
        await d.time.advance(6);
        await triesToLeave();
        const yes = (await open(d.second)).find(({ text }) => text === 'Yes');
        row('20', 'asked whether they will', yes !== undefined, true);
        await d.second.click(`widget:${yes!.id}`);
        await d.time.advance(CLICK_TICKS);
        row('20', 'the other is told', (await chat(d.first)).includes(`Well done! ${theirs.displayName} resigned!`), true);
        row('20', 'both out of the arena', [inRing(mine), inRing(theirs)], [false, false]);
        await click(d.first, VICTORY_SCREEN, CLAIM);
        row('20', 'and the stake is lost by it', [held(mine), held(theirs)], [{ [LOBSTER]: 1 }, {}]);

        await together();
        await enterWith([NO_FORFEIT]);
        await triesToLeave();
        row('20', 'no giving up', [inRing(theirs), (await open(d.second)).some(({ text }) => text === 'Yes')], [true, false]);
        await bringTogether();
        setHitpoints(mine, 1);
        await d.second.click((await seen(d.second, d.scene.username)).ref, 'Fight');
        await fightOut(mine);
        await click(d.second, VICTORY_SCREEN, CLAIM);

        await put(theirs, SCOREBOARD.x, SCOREBOARD.y - 2);
        await d.second.click(`object:${SCOREBOARD.id}@${SCOREBOARD.x},${SCOREBOARD.y}`, 'View');
        await d.time.advance(8);
        row('20', 'the board', await screenOf(d.second), SCOREBOARD_SCREEN);
        await d.second.screenshot('.harness/duel-seen-board.png');
        const lines = (await texts(d.second, SCOREBOARD_SCREEN)).filter(text => text.includes(mine.displayName));
        row('20', 'the last duel first', lines.length, 2);
        row('20', 'who won the last', lines[0]?.startsWith(theirs.displayName), true);
        row('20', 'who won the one before', lines[1]?.startsWith(mine.displayName), true);
        judged();
    }, 600_000);
});
