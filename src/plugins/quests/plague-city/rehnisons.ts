import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { takeOne } from '@plugins/items/take-one';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { Mood } from '@plugins/quests/mesanim';
import { speaker } from './speakers';
import { Item, Stage, TED, comesTo, stageOf } from './stages';

const LEAF = 2538;

/** Their door: Ted lets in whoever brings his book back, and is glad to see them from then on. */
export const opensRehnisons: objectInteractionActionHandler = async ({ player, object }) => {
    const entering = onDoorAxis(player, object);
    if (!entering || stageOf(player) >= Stage.returnedBook) {
        await walkThroughDoor(player, object, LEAF, entering);
        return;
    }
    const speakers = [player, speaker(player, TED, 'ted')];
    const hasBook = stageOf(player) === Stage.showedPicture && player.inventory.has(Item.book);
    const stood = player.position.copy();
    const heard = await dialogue(speakers, [
        ted => [Mood.angry, `Go away. We don't want any.`],
        ...(hasBook
            ? [
                  player => [Mood.neutral, `I'm a friend of Jethick's, I have come to return a book he borrowed.`],
                  ted => [Mood.neutral, `Oh... Why didn't you say, come in then.`],
              ]
            : []),
    ]);
    if (!heard || !hasBook || !player.position.equals(stood) || !takeOne(player, Item.book)) {
        return;
    }
    comesTo(player, Stage.returnedBook);
    await walkThroughDoor(player, object, LEAF, true);
    await dialogue(speakers, [
        item => [Item.book, `You hand the book to Ted as you enter.`],
        ted => [Mood.happy, `Thanks, I've been missing that.`],
    ]);
};

const ofElena = (player: Player): DialogueTree => {
    const stage = stageOf(player);
    if (stage >= Stage.freedElena) {
        return [
            npc => [Mood.quiz, `Any luck finding Elena yet?`],
            player => [Mood.happy, `Yes, she is safe at home now.`],
            npc => [Mood.happy, `That's good to hear, she helped us a lot.`],
        ];
    }
    if (stage >= Stage.spokeToMilli) {
        return [
            npc => [Mood.quiz, `Any luck finding Elena yet?`],
            player => [Mood.sad, `Not yet...`],
            npc => [Mood.sad, `I wish you luck, she did a lot for us.`],
        ];
    }
    return [
        player => [Mood.happy, `Hi, I hear a woman called Elena is staying here.`],
        npc => [Mood.sad, `Yes she was staying here, but slightly over a week ago she was getting ready to go back.`],
        execute(() => comesTo(player, Stage.spokeToParents)),
        npc => [
            Mood.sad,
            `However she never managed to leave. My daughter Milli was playing near the west wall when she saw some shadowy figures jump out and grab her. Milli is upstairs if you wish to speak to her.`,
        ],
    ];
};

/** Ted and Martha alike. Who is let in to them has brought the book back; whoever stood in their house on the day the quest came has not, and is not known. */
export const talkToParents: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'npc' }],
        stageOf(player) < Stage.returnedBook ? [npc => [Mood.angry, `Go away. We don't want any.`]] : ofElena(player),
    );
};

const milliTells = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Hello. Your parents say you saw what happened to Elena...`],
    milli => [Mood.sad, `*sniff* Yes I was near the south east corner when I saw Elena walking by.`],
    milli => [
        Mood.sad,
        `I was about to run to greet her when some men jumped out. They shoved a sack over her head and dragged her into a building.`,
    ],
    execute(() => comesTo(player, Stage.spokeToMilli)),
    player => [Mood.quiz, `Which building?`],
    milli => [Mood.sad, `It was the boarded up building with no windows in the south east corner of West Ardougne.`],
];
const milliAsks = (player: Player): DialogueTree => [
    milli => [Mood.quiz, `Have you found Elena yet?`],
    ...(stageOf(player) >= Stage.freedElena
        ? [
              player => [Mood.happy, `Yes, she's safe at home.`],
              milli => [Mood.neutral, `I hope she comes and visits sometime.`],
              player => [Mood.neutral, `Maybe.`],
          ]
        : [player => [Mood.sad, `No, I'm still looking.`], milli => [Mood.sad, `I hope you find her. She was nice.`]]),
];

export const talkToMilli: npcInteractionActionHandler = async ({ player, npc }) => {
    const speakers = [player, { npc, key: 'milli' }];
    if (stageOf(player) < Stage.spokeToParents) {
        // Lost City's, off a film (UkF8Aqrck4Y, 5:40)
        if (await dialogue(speakers, [player => [Mood.happy, `Hello.`]])) {
            player.sendMessage('Milli ignores you.');
        }
        return;
    }
    await dialogue(speakers, stageOf(player) === Stage.spokeToParents ? milliTells(player) : milliAsks(player));
};
