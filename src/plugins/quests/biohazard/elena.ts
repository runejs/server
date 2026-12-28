import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { takeOne } from '@plugins/items/take-one';
import { Mood } from '@plugins/quests/mesanim';
import { notes as plagueCityNotes } from '@plugins/quests/plague-city/stages';
import { waitsThere } from '@plugins/quests/waits-there';
import { Item, Stage, VIALS, carries, gives, goesFrom, isDone, stageOf } from './stages';

/** Elena at home, who begins the quest and hears of its end. The faces are Lost City's. */

const TRIES = `I'll try to retrieve it for you.`;
const GOOD_LUCK = `Well, good luck.`;
const begins = (player: Player): void => {
    if (goesFrom(player, Stage.notStarted, Stage.started)) {
        plagueCityNotes(player, { tunnelIsFilled: true });
    }
};
const asksForHelp = (player: Player): DialogueTree => [
    player => [Mood.happy, `Good day to you, Elena.`],
    elena => [Mood.happy, `You too, thanks for freeing me.`],
    elena => [Mood.sad, `It's just a shame the mourners confiscated my equipment.`],
    player => [Mood.quiz, `What did they take?`],
    elena => [
        Mood.neutral,
        `My distillator, I can't test any plague samples without it. They're holding it in the mourner quarters in West Ardougne.`,
    ],
    elena => [Mood.neutral, `I must somehow retrieve that distillator if I am to find a cure for this awful affliction.`],
    options => [
        TRIES,
        [
            player => [Mood.neutral, TRIES],
            elena => [
                Mood.neutral,
                `I was hoping you would say that. Unfortunately they discovered the tunnel and filled it in. We need another way over the wall.`,
            ],
            player => [Mood.quiz, `Any ideas?`],
            execute(() => begins(player)),
            elena => [
                Mood.neutral,
                `My father's friend Jerico is in communication with West Ardougne. He might be able to help us, he lives next to the chapel.`,
            ],
        ],
        GOOD_LUCK,
        [player => [Mood.neutral, GOOD_LUCK], elena => [Mood.confused, `Thanks traveller.`]],
    ],
];

const HARD_TO_GO = `I just find it hard to say goodbye sometimes.`;
const LOST_STUFF = `I'm afraid I've lost some of the stuff that you gave me...`;
const FORGOTTEN = `I've forgotten what I need to do.`;
/** Whatever is not in the pack of the four she gives again, as often as she is asked. */
const isBackAgain = (player: Player): DialogueTree => [
    elena => [Mood.quiz, `What are you doing back here?`],
    options => [
        HARD_TO_GO,
        [
            player => [Mood.sad, HARD_TO_GO],
            elena => [Mood.confused, `Yes... I have feelings for you too...`],
            elena => [Mood.angry, `Now get back to work!`],
        ],
        LOST_STUFF,
        [
            player => [Mood.sad, LOST_STUFF],
            elena => [Mood.neutral, `That's alright, I've got plenty.`],
            execute(() => {
                [...VIALS, Item.sample].filter(item => !carries(player, item)).forEach(item => gives(player, item));
                player.sendMessage('Elena replaces your items.');
            }),
            elena => [
                Mood.neutral,
                `Ok, so that's your colourless Ethenea... Some highly toxic sulphuric broline... And some bog-standard liquid honey...`,
            ],
            player => [Mood.happy, `Great, I'll be on my way.`],
        ],
        FORGOTTEN,
        [
            player => [Mood.sad, FORGOTTEN],
            elena => [
                Mood.neutral,
                `Go to Rimmington and get some touch paper from the chemist. Use his errand boys to smuggle the vials into Varrock. Then collect the samples and take them to Guidor, my old mentor.`,
            ],
            player => [Mood.neutral, `Ok, I'll get to it.`],
        ],
    ],
];

const HAS_NOTHING: DialogueTree = [
    elena => [Mood.quiz, `So, have you managed to retrieve my distillator?`],
    player => [Mood.sad, `I'm afraid not.`],
    elena => [Mood.sad, `Oh, you haven't... People may be dying even as we speak.`],
];

const HEARS_THE_TRUTH = (player: Player): DialogueTree => [
    elena => [Mood.happy, `You're back! So what did Guidor say?`],
    player => [Mood.confused, `Nothing.`],
    elena => [Mood.confused, `What?`],
    player => [Mood.confused, `He said that there is no plague.`],
    elena => [Mood.quiz, `So what, this thing has all been a big hoax?`],
    player => [Mood.neutral, `Or maybe we're about to uncover something huge.`],
    elena => [Mood.neutral, `Then I think this thing may be bigger than both of us.`],
    player => [Mood.quiz, `What do you mean?`],
    elena => [Mood.neutral, `I mean you need to go right to the top... You need to see the King of East Ardougne!`],
    execute(() => goesFrom(player, Stage.knowsTheTruth, Stage.toldElena)),
];

const NOT_FOUND_YET: DialogueTree = [
    player => [Mood.happy, `Hello again.`],
    elena => [Mood.quiz, `You're back, did you find the distillator?`],
    player => [Mood.sad, `I'm afraid not.`],
    elena => [Mood.sad, `I can't test the samples without the distillator. Please don't give up until you find it.`],
];

/** Lost City is silent while the feed lies on the tower and the birds are still in their cage: UNVERIFIED (CB-121), she says what she said before it. */
const answer = (player: Player): DialogueTree => {
    const stage = stageOf(player);
    if (isDone(player)) {
        return [
            player => [Mood.happy, `Hello Elena.`],
            elena => [Mood.happy, `Hey, how are you?`],
            player => [Mood.happy, `Good thanks, yourself?`],
            elena => [Mood.happy, `Not bad, let me know when you hear from King Lathas again.`],
            player => [Mood.happy, `Will do.`],
        ];
    }
    if (stage === Stage.notStarted) return asksForHelp(player);
    if (stage === Stage.started) {
        return [
            player => [Mood.happy, `Hello Elena.`],
            elena => [Mood.happy, `Hello brave adventurer. Any luck finding my distillator?`],
            player => [Mood.sad, `No, I'm afraid not.`],
            elena => [Mood.neutral, `Speak to Jerico, he will help you to cross the wall. He lives next to the chapel.`],
        ];
    }
    if (stage <= Stage.threwFeed) {
        return [
            player => [Mood.happy, `Hello Elena, I've spoken to Jerico.`],
            elena => [Mood.quiz, `Was he able to help?`],
            player => [Mood.neutral, `He has two friends who will help me cross the wall, but first I need to distract the watch tower.`],
            elena => [Mood.confused, `Hmm, could be tricky.`],
        ];
    }
    if (stage === Stage.freedPigeons) {
        return [
            player => [Mood.happy, `Elena, I've distracted the guards at the watch tower.`],
            elena => [Mood.neutral, `Yes, I saw. Quickly meet with Jerico's friends and cross the wall before the pigeons fly off.`],
        ];
    }
    if (stage < Stage.hasDistillator) return NOT_FOUND_YET;
    if (stage === Stage.hasDistillator) return HAS_NOTHING;
    if (stage < Stage.knowsTheTruth) return isBackAgain(player);
    return stage === Stage.knowsTheTruth
        ? HEARS_THE_TRUTH(player)
        : [player => [Mood.happy, `Hello Elena.`], elena => [Mood.neutral, `You must go see King Lathas immediately!`]];
};

/** Three ticks between her boxes, which are Lost City's `p_delay(2)`. */
const PAUSE = 2;

/** The distillator handed over, and what she makes of the plague with it. */
const testsSamples = async (speakers: Parameters<typeof dialogue>[0], player: Player): Promise<void> => {
    const heard = await dialogue(speakers, [
        elena => [Mood.quiz, `So, have you managed to retrieve my distillator?`],
        player => [Mood.happy, `Yes, here it is!`],
        elena => [Mood.happy, `You have? That's great! Now can you pass me those reaction agents please?`],
        execute(() => player.sendMessage('You hand Elena the distillator and an assortment of vials.')),
        player => [Mood.neutral, `Those look pretty fancy.`],
        elena => [
            Mood.neutral,
            `Well, yes and no. The liquid honey isn't worth much, but the others are. Especially this colourless ethenea. Be careful with the sulphuric broline, it's highly poisonous.`,
        ],
        player => [Mood.neutral, `You're not kidding, I can smell it from here!`],
    ]);
    if (!heard || !(await waitsThere(player, PAUSE))) {
        return;
    }
    player.sendMessage('Elena puts the agents through the distillator.');
    const isTold = await dialogue(speakers, [
        elena => [Mood.confused, `I don't understand... the touch paper hasn't changed colour at all...`],
        elena => [
            Mood.neutral,
            `You'll need to go and see my old mentor Guidor. He lives in Varrock. Take these vials and this sample to him.`,
        ],
    ]);
    if (!isTold || stageOf(player) !== Stage.hasDistillator || !takeOne(player, Item.distillator)) {
        return;
    }
    goesFrom(player, Stage.hasDistillator, Stage.gaveDistillator);
    // What does not fit is not given, as Lost City saw it on a film (_ZNalEQB70o, 10:37); she has more
    for (const item of [Item.honey, Item.ethenea, Item.broline, Item.sample]) {
        if (player.inventory.hasSpace()) {
            gives(player, item);
        }
    }
    player.sendMessage('Elena gives you three vials and a sample in a tin container.');
    if (!(await waitsThere(player, PAUSE))) {
        return;
    }
    await dialogue(speakers, [
        elena => [Mood.neutral, `But first you'll need some more touch paper. Go and see the chemist in Rimmington.`],
        elena => [Mood.neutral, `Just don't get into any fights, and be careful who you speak to.`],
        elena => [Mood.neutral, `Those vials are fragile, and plague carriers don't tend to be too popular.`],
    ]);
};

export const talkToElena: npcInteractionActionHandler = async ({ player, npc }) => {
    const speakers = [player, { npc, key: 'elena' }];
    if (stageOf(player) === Stage.hasDistillator && carries(player, Item.distillator)) {
        await testsSamples(speakers, player);
        return;
    }
    await dialogue(speakers, answer(player));
};
