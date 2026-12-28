import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { takeOne } from '@plugins/items/take-one';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { npcNear } from '@plugins/quests/fight-arena/stages';
import { Mood } from '@plugins/quests/mesanim';
import { Item, Stage, VIALS, carries, goesFrom, isBetween, isDressedAsPriest, stageOf } from './stages';

/** Guidor on his sickbed in Varrock, and his wife, who lets nobody in but a priest. */

const WIFE = 'rs:guidor_s_wife';
const LEAF = 2033;

export const opensBedroom: objectInteractionActionHandler = async ({ player, object }) => {
    const entering = onDoorAxis(player, object);
    if (entering && stageOf(player) < Stage.hasTouchPaper) {
        await dialogue([player], [player => [Mood.neutral, `That's someone's bedroom. I'm not going in there without a reason.`]]);
        return;
    }
    if (entering && !isDressedAsPriest(player)) {
        player.sendMessage("Guidor's wife refuses to let you enter.");
        const wife = npcNear(player, WIFE, 5);
        if (wife) {
            await dialogue(
                [player, { npc: wife, key: 'wife' }],
                [
                    wife => [Mood.sad, `Please leave my husband alone. He's very sick, and I don't want anyone bothering him.`],
                    player => [Mood.quiz, `I'm sorry to hear that. Is there anything I can do?`],
                    wife => [Mood.sad, `Thank you, but I just want him to see a priest.`],
                    player => [Mood.neutral, `A priest? Hmmm...`],
                ],
            );
        }
        return;
    }
    if (entering) {
        player.sendMessage("Guidor's wife allows you to go in.");
    }
    await walkThroughDoor(player, object, LEAF, entering);
};

const wifeSays = (player: Player): DialogueTree => {
    const stage = stageOf(player);
    if (stage < Stage.hasTouchPaper) return [wife => [Mood.sad, `Oh dear! Oh dear! I don't have time to chat!`]];
    if (stage === Stage.knowsTheTruth) {
        return [player => [Mood.neutral, `Hello again.`], wife => [Mood.sad, `Hello there. I fear Guidor may not be long for this world!`]];
    }
    if (stage > Stage.knowsTheTruth) {
        return [
            player => [Mood.neutral, `Hello.`],
            wife => [Mood.sad, `Oh hello, I can't chat now. I have to keep an eye on my husband. He's very ill!`],
            player => [Mood.sad, `I'm sorry to hear that!`],
        ];
    }
    return isDressedAsPriest(player)
        ? [
              wife => [Mood.sad, `Father, thank heavens you're here! My husband is very ill! Perhaps you could read him his final rites?`],
              player => [Mood.neutral, `I'll see what I can do.`],
          ]
        : [
              player => [Mood.neutral, `Hello, I'm a friend of Elena, here to see Guidor.`],
              wife => [
                  Mood.sad,
                  `I'm afraid...(she sobs)...that Guidor is not long for this world! So I'm not letting people see him now.`,
              ],
              player => [Mood.neutral, `I'm really sorry to hear about Guidor.`],
              player => [Mood.angry, `But I do have some very important business to attend to!`],
              wife => [
                  Mood.angry,
                  `You heartless rogue! What could be more important than Guidor's life? A life spent well, if not always wisely... I just hope that Saradomin shows mercy on his soul!`,
              ],
              player => [Mood.confused, `Guidor is a religious man?`],
              wife => [Mood.sad, `Oh god no! But I am! If only I could get him to see a priest!`],
          ];
};
export const talkToWife: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, { npc, key: 'wife' }], wifeSays(player));
};

const NEEDED = [...VIALS, Item.sample, Item.paper];
const WHY_ELENA = `That's why Elena wanted you to do it.`;
const WHAT_MEANS = `So what does that mean exactly?`;
const NO_PLAGUE: DialogueTree = [
    guidor => [Mood.neutral, `I don't know what this sample is, but it certainly isn't toxic.`],
    player => [Mood.quiz, `So what about the plague?`],
    guidor => [Mood.angry, `Don't you understand? There is no Plague!`],
    guidor => [
        Mood.neutral,
        `I'm very sorry, I can see that you've worked very hard for this... ... but it seems that someone has been lying to you.`,
    ],
    guidor => [Mood.confused, `The only question is...\n... why?`],
];
const tests = (player: Player): DialogueTree => [
    execute(() => {
        if (stageOf(player) === Stage.hasTouchPaper && NEEDED.every(item => carries(player, item))) {
            NEEDED.forEach(item => takeOne(player, item));
            player.sendMessage('You give him the vials and the touch paper.');
            goesFrom(player, Stage.hasTouchPaper, Stage.knowsTheTruth);
        }
    }),
    guidor => [Mood.neutral, `Now I'll just apply these to the sample and... I don't get it... the touch paper has remained the same.`],
    options => [
        WHY_ELENA,
        [
            player => [Mood.neutral, `That's why Elena wanted you to do it, because she wasn't sure what was happening.`],
            guidor => [Mood.neutral, `Well that's just it, nothing has happened.`],
            ...NO_PLAGUE,
        ],
        WHAT_MEANS,
        [player => [Mood.quiz, WHAT_MEANS], ...NO_PLAGUE],
    ],
];
const isShown = (player: Player): DialogueTree => {
    const upToWork: DialogueTree = [
        guidor => [Mood.quiz, `Elena eh?`],
        player => [Mood.neutral, `Yes, she wants you to analyse it. You might be the only one who can help.`],
        guidor => [Mood.happy, `Right then, sounds like we'd better get to work!`],
    ];
    if (!carries(player, Item.sample)) {
        return [
            ...upToWork,
            guidor => [
                Mood.neutral,
                `Seems like you don't actually HAVE the plague sample. It's a long way to come empty-handed... and quite a long way back to.`,
            ],
        ];
    }
    const wants: DialogueTree = [
        ...upToWork,
        player => [Mood.happy, `I have the plague sample.`],
        guidor => [Mood.neutral, `Now I'll be needing some liquid honey, some sulphuric broline, and then...`],
        player => [Mood.happy, `... some ethenea?`],
        guidor => [Mood.happy, `Indeed!`],
    ];
    if (!VIALS.every(vial => carries(player, vial))) {
        return [
            ...wants,
            guidor => [Mood.neutral, `Look, I need all three reagents to test the plague sample. Come back when you've got them.`],
        ];
    }
    return carries(player, Item.paper)
        ? [...wants, leadTo(tests)]
        : [...wants, guidor => [Mood.neutral, `Oh. You don't have any touch paper, and so I won't be able to help after all.`]];
};

const STOP_PLAGUE = `I've come to ask your assistance in stopping a plague.`;
const BLESS = `I was just going to bless your room and I've done that now.`;
const NO_WELL = `No! Well, yes...`;
const SENT = `I've been sent by your old pupil Elena.`;
const asksGuidor = (): DialogueTree => [
    player => [Mood.neutral, `Hello, you must be Guidor. I understand that you are unwell.`],
    guidor => [Mood.angry, `Is my wife asking priests to visit me now? I'm a man of science for god's sake.`],
    guidor => [Mood.neutral, `Ever since she heard rumors of a plague carrier travelling from Ardougne she's kept me under house arrest.`],
    guidor => [Mood.sad, `Of course she means well, and I am quite frail now... So what brings you here?`],
    options => [
        STOP_PLAGUE,
        [
            player => [
                Mood.neutral,
                `Well it's funny you should ask actually... I've come to ask your assistance in stopping a plague that could kill thousands.`,
            ],
            guidor => [Mood.shock, `So you're the plague carrier!`],
            options => [
                NO_WELL,
                [
                    player => [Mood.neutral, `No! Well, yes... but not exactly. It's contained in a sealed unit from Elena.`],
                    leadTo(isShown),
                ],
                SENT,
                [player => [Mood.neutral, `I've been sent by your old pupil Elena, she's trying to halt the virus.`], leadTo(isShown)],
            ],
        ],
        BLESS,
        [player => [Mood.neutral, `Oh, nothing, I was just going to bless your room and I've done that now. Goodbye.`]],
    ],
];

export const talkToGuidor: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'guidor' }],
        isBetween(player, Stage.notStarted, Stage.hasTouchPaper)
            ? asksGuidor()
            : [
                  player => [Mood.happy, `Hello again Guidor.`],
                  guidor => [Mood.neutral, `Well, hello traveller. I still can't understand why they would lie about the plague.`],
                  player => [Mood.neutral, `It's strange, anyway how are you doing?`],
                  guidor => [Mood.neutral, `I'm hanging in there.`],
                  player => [Mood.neutral, `Good for you.`],
              ],
    );
};
