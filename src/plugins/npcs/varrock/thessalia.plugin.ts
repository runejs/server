import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import type { Appearance } from '@engine/world/actor/player/player-data';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { type PickerScreen, inARow, openPicker, pickerHooks } from '@plugins/npcs/makeover/picker';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';

/**
 * Thessalia's clothes shop in Varrock, and her makeover: another top or other legwear for 500 coins. The words, moods and
 * price are Lost City 377's thessalia.rs2 (from a video of the time; OSRS has since made it free). The screens are the
 * 435's own, and the kits behind their pictures are those whose models the pictures show: her long narrow skirt and long
 * skirt are the other way round in Lost City, and the tatty legs have no picture. Trade is the shops plugin's. The scythe
 * and bunny ears she hands back come with the holidays, which are not built.
 */
const THESSALIA = 'rs:thessalia';
const SHOP = 'rs:shop/clotheshop';
const PRICE = 500;
/** Lost City's npc_find(coord, thessalia, 4): she admires the outfit only when she is still about. */
const ADMIRING_RANGE = 4;

const STYLE_VARP = 261;
const ARMS_VARP = 262;
const COLOUR_VARP = 263;
const CONFIRM = 106;
const FIRST_COLOUR = 90;
const COLOURS = 16;

const COMPLIMENTS = [
    `Totally cool! That outfit looks great!`,
    `Very stylish! It really suits you!`,
    `Woah! Fabulous! You look absolutely great!`,
    `Wow! Good choice! You're looking great!`,
    `WoooOOOooo! Hot stuff!`,
    `Fantastic! You should be a model!`,
];

export interface Catalogue {
    screen: PickerScreen;
    /** What the player looks like with these picked. */
    wear: (look: Appearance, picked: number[]) => Appearance;
    /** What of it the player wears now: 0 for what has no picture. */
    worn: (look: Appearance) => number[];
    incomplete: string;
}

/** A top: its style, its arms and one colour for both. */
const top = (widget: number, firstStyle: number, kits: number[], armKits: number[]): Catalogue => ({
    screen: {
        widget,
        confirm: CONFIRM,
        choices: [
            { varp: STYLE_VARP, buttons: new Map(inARow(firstStyle, kits.length)) },
            { varp: ARMS_VARP, buttons: new Map(inARow(firstStyle + kits.length, armKits.length)) },
            { varp: COLOUR_VARP, buttons: new Map(inARow(FIRST_COLOUR, COLOURS)) },
        ],
    },
    wear: (look, [style, arms, colour]) => ({
        ...look,
        torso: kits[style - 1],
        arms: armKits[arms - 1],
        torsoColor: colour - 1,
    }),
    worn: ({ torso, arms, torsoColor }) => [kits.indexOf(torso) + 1, armKits.indexOf(arms) + 1, torsoColor + 1],
    incomplete: 'You must make a selection from all three categories.',
});

/** Legwear: the values its pictures stand for and their kits, in order. Its colours begin with the last, emerald. */
const legwear = (widget: number, firstStyle: number, kits: [value: number, kit: number][]): Catalogue => ({
    screen: {
        widget,
        confirm: CONFIRM,
        choices: [
            { varp: STYLE_VARP, buttons: new Map(kits.map(([value], k) => [firstStyle + k, value])) },
            {
                varp: COLOUR_VARP,
                buttons: new Map(inARow(FIRST_COLOUR, COLOURS).map(([button, value]) => [button, (value % COLOURS) + 1])),
            },
        ],
    },
    wear: (look, [style, colour]) => ({ ...look, legs: new Map(kits).get(style)!, legColor: colour - 1 }),
    worn: ({ legs, legColor }) => [kits.find(([, kit]) => kit === legs)?.[0] ?? 0, legColor + 1],
    incomplete: 'You must make a selection from both categories.',
});

/** Her catalogues; a house's wardrobe has the same (skills/construction/bedroom.plugin.ts). */
export const CATALOGUES = {
    mansTop: top(207, 157, [18, 19, 21, 20, 23, 22, 25], [26, 27, 28, 29, 30, 31]),
    womansTop: top(202, 146, [56, 57, 58, 59, 60], [61, 62, 63, 64, 65]),
    mansLegwear: legwear(206, 128, [
        [1, 36],
        [2, 37],
        [3, 38],
        [4, 39],
    ]),
    womansLegwear: legwear(201, 131, [
        [1, 70],
        [2, 71],
        [3, 72],
        [4, 74],
        [5, 73],
        [7, 76],
        [8, 77],
    ]),
};

const dress = (player: Player, npc: Npc, catalogue: Catalogue) => async (picked: number[]) => {
    if (picked.includes(0)) {
        player.sendMessage(catalogue.incomplete);
        return;
    }
    player.interfaceState.closeAllSlots();
    if (coinsHeld(player) < PRICE) {
        player.sendMessage('You do not have enough money.');
        return;
    }
    payCoins(player, PRICE);
    player.appearance = catalogue.wear(player.appearance, picked);
    player.updateFlags.appearanceUpdateRequired = true;
    if (npc.exists && npc.position.distanceBetween(player.position) <= ADMIRING_RANGE) {
        const compliment = COMPLIMENTS[randomBetween(0, COMPLIMENTS.length - 1)];
        await dialogue([player, { npc, key: 'thessalia' }], [thessalia => [Mood.happy, compliment], player => [Mood.happy, `Thanks!`]]);
    }
};

/**
 * What she gives for a token of the frogs' (random-events/frogs.plugin.ts): a frog's mask, or the clothes of the prince or the princess,
 * as the player is a man or a woman (tip.it, 31 October 2006). The words are the OSRS wiki's from before 2024.
 *
 * UNVERIFIED (MR-66): the words for 2006. A film of a token exchanged would settle them.
 */
const TOKEN = 'rs:frog_token';

const exchanges = (player: Player, costume: string[]): void => {
    if (player.removeFirstItem(gameId(TOKEN)) !== -1) {
        costume.forEach(piece => giveOrDrop(player, { itemId: gameId(piece), amount: 1 }));
    }
};

const tokenChoices = (player: Player): DialogueTree => {
    const [title, outfit] =
        player.appearance.gender === 1
            ? ['princess', ['rs:princess_blouse', 'rs:princess_skirt']]
            : ['prince', ['rs:prince_tunic', 'rs:prince_leggings']];
    const choice = (words: string, costume: string[]): [string, DialogueTree] => [
        words,
        [player => [Mood.happy, words], execute(() => exchanges(player, costume)), thessalia => [Mood.happy, 'There you go!']],
    ];
    return [
        player => [Mood.neutral, 'I have a frog token.'],
        thessalia => [Mood.happy, `That entitles you to a free costume! Do you want a frog mask or a ${title} outfit?`],
        options => [...choice('A frog mask, please!', ['rs:frog_mask']), ...choice(`A frog ${title} outfit, please!`, outfit as string[])],
    ];
};

const takesToken: itemOnNpcActionHandler = ({ player, npc }) => void dialogue([player, { npc, key: 'thessalia' }], tokenChoices(player));

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    let wants: 'shop' | Catalogue | null = null;
    const woman = player.appearance.gender === 1;
    const clothes = [
        `I'd just like to buy some clothes.`,
        [player => [Mood.neutral, `I'd just like to buy some clothes.`], execute(() => (wants = 'shop'))],
    ];
    const noThanks = [
        `No, thank you.`,
        [player => [Mood.neutral, `No, thank you.`], thessalia => [Mood.happy, `Well, please return if you change your mind.`]],
    ];
    const choose = (catalogue: Catalogue): DialogueTree => [
        thessalia => [
            Mood.happy,
            `Just select what style and colour you would like from this catalogue, and then give me the 500 coins when you've picked.`,
        ],
        execute(() => (wants = catalogue)),
    ];
    await dialogue(
        [player, { npc, key: 'thessalia' }],
        [
            thessalia => [Mood.quiz, `Do you want to buy any fine clothes?`],
            options => [
                `What have you got?`,
                [
                    player => [Mood.quiz, `What have you got?`],
                    thessalia => [
                        Mood.happy,
                        `Well, I have a number of fine pieces of clothing on sale or, if you prefer I can offer you an exclusive, total clothing makeover?`,
                    ],
                    options => [
                        `Tell me more about this makeover.`,
                        [
                            player => [Mood.neutral, `Tell me more about this makeover.`],
                            thessalia => [Mood.happy, `Certainly!`],
                            thessalia => [
                                Mood.happy,
                                `Here at Thessalia's fine clothing boutique, we offer a unique service where we will totally revamp your outfit to your choosing, for... wait for it...`,
                            ],
                            thessalia => [
                                Mood.happy,
                                `A fee of only 500 gold coins! Tired of always wearing the same old outfit, day in, day out? This is the service for you!`,
                            ],
                            thessalia => [
                                Mood.happy,
                                `So what do you say? Interested? We can change either your top, or your legwear for only 500 gold an item!`,
                            ],
                            options => [
                                `I'd like to change my top please.`,
                                choose(woman ? CATALOGUES.womansTop : CATALOGUES.mansTop),
                                `I'd like to change my legwear please.`,
                                choose(woman ? CATALOGUES.womansLegwear : CATALOGUES.mansLegwear),
                                ...clothes,
                                ...noThanks,
                            ],
                        ],
                        ...clothes,
                    ],
                ],
                ...noThanks,
                ...(player.inventory.has(gameId(TOKEN)) ? ['I have a frog token...', tokenChoices(player)] : []),
            ],
        ],
    );
    if (wants === 'shop') {
        findShop(SHOP)?.open(player);
    } else if (wants) {
        const catalogue: Catalogue = wants;
        openPicker(
            player,
            catalogue.screen,
            catalogue.screen.choices.map(() => 0),
            dress(player, npc, catalogue),
        );
    }
};

export default {
    pluginId: 'rs:thessalia',
    hooks: [
        { type: 'npc_interaction', npcs: THESSALIA, options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk },
        { type: 'item_on_npc', npcs: THESSALIA, itemIds: TOKEN, walkTo: true, handler: takesToken },
        ...Object.values(CATALOGUES).flatMap(({ screen }) => pickerHooks(screen)),
    ],
};
