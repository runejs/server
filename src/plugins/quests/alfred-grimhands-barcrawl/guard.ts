import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { CARD, QUEST_ID, Stage, blankCard, stageOf, visitedAllBars } from './stages';

/**
 * The barbarian guard at the outpost's gate: Lost City 377's barbarian_outpost_guard.rs2, whose lines the OSRS transcript has too.
 * He starts the barcrawl, gives a new card for a lost one, and takes the signed card and lets the player in. The gate sends a player
 * who has not finished to him. His first talk, with its misspelt "challange" and its plain boxes without the card's picture, is on two
 * films of Old School's first months, the game of August 2007 (xM03zMoYlAs, 26 May 2013, 1:48 and 9:58; hE2dmiDaoK4, 13 June 2013, 1:06).
 */
// UNVERIFIED (CQ-62): what he says of a lost card, and "my barcrawl card is in my bank now", which is RuneScape Classic's: OSRS has
// "stored somewhere for safe-keeping" for its later kinds of storage. A film of a player coming to him without the card would settle it.
const giveCard = (player: Player): void => giveOrDrop(player, { itemId: gameId(CARD), amount: 1 });

/** Every card the player has, carried or banked: the guard keeps the signed one, and its copies go with it. */
const takeCards = (player: Player): void => {
    for (const container of [player.inventory, player.bank]) {
        container.findAll(gameId(CARD)).forEach(slot => container.set(slot, null));
    }
};

const start = (player: Player): DialogueTree => [
    guard => [Mood.neutral, 'Oi, whaddya want?'],
    options => [
        'I want to come through this gate.',
        [
            player => [Mood.neutral, 'I want to come through this gate.'],
            guard => [Mood.neutral, "Barbarians only. Are you a barbarian? You don't look like one."],
            options => [
                "Hmm, yep you've got me there.",
                [player => [Mood.sad, "Hmm, yep you've got me there."]],
                'Looks can be deceiving, I am in fact a barbarian.',
                [
                    player => [Mood.shifty, 'Looks can be deceiving, I am in fact a barbarian.'],
                    guard => [Mood.shifty, "If you're a barbarian you need to be able to drink like one. We barbarians like a good drink."],
                    guard => [
                        Mood.happy,
                        'I have the perfect challange for you... The Alfred Grimhand Barcrawl! First completed by Alfred Grimhand.',
                    ],
                    execute(() => {
                        player.setQuestProgress(QUEST_ID, Stage.started);
                        blankCard(player);
                        giveCard(player);
                    }),
                    text => 'The guard hands you a Barcrawl card',
                    guard => [
                        Mood.neutral,
                        "Take that card to each of the bars named on it. The bartenders will know what it means. We're kinda well known.",
                    ],
                    guard => [
                        Mood.neutral,
                        "They'll give you their strongest drink and sign your card. When you've done all that, we'll be happy to let you in.",
                    ],
                ],
            ],
        ],
        'I want some money.',
        [player => [Mood.neutral, 'I want some money.'], guard => [Mood.angry, 'Do I look like a bank to you?']],
    ],
];

const progress = (player: Player): DialogueTree => {
    const asking: DialogueTree = [guard => [Mood.quiz, "So, how's the Barcrawl coming along?"]];
    if (!player.inventory.has(CARD) && !player.bank.has(CARD)) {
        return [
            ...asking,
            player => [Mood.sad, "I've lost my barcrawl card..."],
            guard => [Mood.angry, "What are you like? You're gonna have to start all over now."],
            execute(() => {
                blankCard(player);
                giveCard(player);
            }),
            text => 'The guard hands you a Barcrawl card',
        ];
    }
    if (!player.inventory.has(CARD)) {
        return [
            ...asking,
            player => [Mood.neutral, 'Not too bad, my barcrawl card is in my bank now.'],
            guard => [Mood.neutral, "You need to take it with you when you're going on a barcrawl."],
        ];
    }
    if (!visitedAllBars(player)) {
        return [
            ...asking,
            player => [Mood.sad, "I haven't finished it yet."],
            guard => [Mood.neutral, 'Well come back when you have, you lightweight.'],
        ];
    }
    return [
        ...asking,
        player => [Mood.confused, "I tink I jusht 'bout done dem all... but I losht count..."],
        execute(() => {
            takeCards(player);
            player.setQuestProgress(QUEST_ID, 'complete');
        }),
        text => 'You give the card to the barbarian',
        guard => [Mood.happy, "Yep that seems fine, you can come in now. I never learned to read, but you look like you've drunk plenty."],
    ];
};

export const talkToGuard: npcInteractionActionHandler = async ({ player, npc }) => {
    const stage = stageOf(player);
    const tree: DialogueTree =
        stage === 'complete' ? [guard => [Mood.happy, "'Ello friend."]] : stage === Stage.notStarted ? start(player) : progress(player);
    await dialogue([player, { npc, key: 'guard' }], tree);
};
