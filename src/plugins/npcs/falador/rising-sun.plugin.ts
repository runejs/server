import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, type Emote, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { extraChoices } from '@plugins/npcs/extra-choices';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins, takeItems } from '@plugins/travel/fare';

/**
 * The barmaids of the Rising Sun, Falador: Emily, and since 20 Feb 2006 Kaylee and Tina. Three ales at three coins, and
 * two coins for an empty glass. The words are the OSRS wiki's Transcript:Kaylee (rev 14961759), the same for all three;
 * Lost City 377's barmaid.rs2 is from before the two came, and gives the ales' and the refusal's moods, 2009scape's
 * bartender the rest (community). Alfred Grimhand's Barcrawl adds a choice (extra-choices.ts), after the ales as in
 * that transcript. Not here: news of a full drop chest (the Party Room's) and the treasure trails.
 */
const BARMAIDS = ['rs:emily', 'rs:kaylee', 'rs:tina'];
/**
 * They serve across the bar, as Lost City 377's have it ([apnpc1] and [apnpcu]): Emily never leaves the far side of it.
 *
 * UNVERIFIED (CW-116): from how far. Lost City names no distance for these two, and three tiles for Tostig and Sam behind bars of
 * their own. A film of 2006 of somebody who orders from further off would settle it.
 */
export const ACROSS_THE_BAR = 3;
const ALE_PRICE = 3;
const GLASS = 'rs:beer_glass';
const GLASS_PRICE = 2;

const ALES: { option: string; mood: Emote; item: string }[] = [
    { option: `One Asgarnian Ale, please.`, mood: Mood.happy, item: 'rs:asgarnian_ale' },
    { option: `I'll try the Mind Bomb.`, mood: Mood.happy, item: 'rs:wizards_mind_bomb' },
    { option: `Can I have a Dwarven Stout?`, mood: Mood.quiz, item: 'rs:dwarven_stout' },
];

/** What came of a talk, done once it is over. */
type Deal = { ale: string } | 'glasses' | null;

const glassesHeld = (player: Player): number => player.inventory.amount(gameId(GLASS));

const glassTalk = (player: Player, sells: () => void): unknown[] => {
    const held = glassesHeld(player);
    if (held === 0) {
        return [];
    }
    const [mine, offer] =
        held === 1
            ? [`I've got this beer glass...`, `We'll buy it for a couple of coins if you're interested.`]
            : [`I've got these beer glasses...`, `Ooh, we'll buy those off you if you're interested. 2 coins per glass.`];
    return [
        mine,
        [
            player => [Mood.happy, mine],
            barmaid => [Mood.happy, offer],
            options => [
                `Okay, sure.`,
                [player => [Mood.happy, `Okay, sure.`], execute(sells)],
                `No thanks, I like empty beer glasses.`,
                [player => [Mood.neutral, `No thanks, I like empty beer glasses.`]],
            ],
        ],
    ];
};

const settle = async (player: Player, npc: Npc, deal: Deal): Promise<void> => {
    if (!deal) {
        return;
    }
    const participants = [player, { npc, key: 'barmaid' }];
    if (deal === 'glasses') {
        const sold = takeItems(player, gameId(GLASS), glassesHeld(player));
        if (sold === 0) {
            return;
        }
        giveOrDrop(player, { itemId: gameId('rs:coins'), amount: sold * GLASS_PRICE });
        await dialogue(participants, [barmaid => [Mood.happy, `There you go.`], player => [Mood.happy, `Thanks!`]]);
        return;
    }
    if (coinsHeld(player) < ALE_PRICE) {
        await dialogue(participants, [
            barmaid => [Mood.angry, `I said 3 coins! You haven't got 3 coins!`],
            player => [Mood.sad, `Sorry, I'll come back another day.`],
        ]);
        return;
    }
    payCoins(player, ALE_PRICE);
    giveOrDrop(player, { itemId: gameId(deal.ale), amount: 1 });
    await dialogue(participants, [player => [Mood.happy, `Thanks, ${npc.name}.`]]);
};

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    let deal: Deal = null;
    const ales: DialogueTree = [
        player => [Mood.quiz, `What ales are you serving?`],
        barmaid => [Mood.happy, `Well, we've got Asgarnian Ale, Wizard's Mind Bomb and Dwarven Stout, all for only 3 coins.`],
        options => [
            ...ALES.flatMap(({ option, mood, item }) => [option, [player => [mood, option], execute(() => (deal = { ale: item }))]]),
            `I don't feel like any of those.`,
            [player => [Mood.neutral, `I don't feel like any of those.`]],
        ],
    ];
    const extra = extraChoices(player, npc);
    const more = [...extra.options, ...glassTalk(player, () => (deal = 'glasses'))];
    await dialogue(
        [player, { npc, key: 'barmaid' }],
        [
            barmaid => [Mood.happy, `Heya! What can I get you?`],
            ...(more.length > 0 ? [options => [`What ales are you serving?`, ales, ...more]] : ales),
        ],
    );
    await extra.follow();
    await settle(player, npc, deal);
};

const givenGlass: itemOnNpcActionHandler = async ({ player, npc }) => {
    let deal: Deal = null;
    const [, tree] = glassTalk(player, () => (deal = 'glasses'));
    await dialogue([player, { npc, key: 'barmaid' }], tree as DialogueTree);
    await settle(player, npc, deal);
};

const tipped: itemOnNpcActionHandler = async ({ player, npc }) => {
    payCoins(player, 1);
    await dialogue([player, { npc, key: 'barmaid' }], [barmaid => [Mood.happy, `Thanks!`]]);
};

export default {
    pluginId: 'rs:rising_sun',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: BARMAIDS,
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            approachRange: ACROSS_THE_BAR,
            handler: talk,
        },
        { type: 'item_on_npc', npcs: BARMAIDS, itemIds: GLASS, walkTo: true, approachRange: ACROSS_THE_BAR, handler: givenGlass },
        { type: 'item_on_npc', npcs: BARMAIDS, itemIds: 'rs:coins', walkTo: true, approachRange: ACROSS_THE_BAR, handler: tipped },
    ],
};
