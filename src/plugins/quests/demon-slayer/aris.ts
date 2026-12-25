import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { schedule } from '@engine/world/task';
import { type GoTo, type Parts, converse } from '@plugins/quests/conversation';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';
import { incantationOf, playArisVision } from './set-pieces/api';
import { QUEST_ID, Stage, setStage, stageOf } from './stages';

/**
 * Gypsy Aris in her tent in Varrock's square: the fortune for a coin, the vision of Wally (the set piece), the
 * incantation and where Silverlight is. The rework's lines are the OSRS wiki transcript's and 2009scape's
 * GypsyArisDialogue (which agree but for OSRS's later renaming of "Gypsy Aris" to "Aris", left out), its moods
 * 2004scape's gypsy.rs2; the branches the rework left alone ("Who are you calling young one?!", her age) are
 * 2004scape's. The quest starts when the vision has played, as 2009scape's WallyCutscenePlugin starts it on the fade
 * back to Aris.
 */

/**
 * Her crystal ball, as OSRS recorded it (recordings 1723, t10369-10373, and 1843, t3219-3222): taken up, looked into, and put
 * back, each with its spot anim and sound. While she looks into it, it glows and hums every tick however slowly she is read: on a
 * film of 16 March 2013 (DAi7yl-AZug) from 0:13.6 to 0:19.7, and on fourteen ticks running in recording 75 (t20601), for all
 * within five tiles; the rest is the player's own to hear.
 */
const CRYSTAL_BALL = {
    attaining: { animation: 4614, graphics: 779, sound: 'rs:sound/ds_crystal_ball_start' },
    returning: { animation: 4615, graphics: 781, sound: 'rs:sound/ds_crystal_ball_end' },
} as const;
const GLOWING = { graphics: 780, sound: 'rs:sound/ds_crystal_ball_anim', heardWithin: 5 };

/** Whose future she is looking into. */
const lookedInto = new WeakSet<Player>();

const useBall = (player: Player, npc: Npc, step: keyof typeof CRYSTAL_BALL) =>
    execute(() => {
        const { animation, graphics, sound } = CRYSTAL_BALL[step];
        lookedInto.delete(player);
        npc.playAnimation(animation);
        npc.playGraphics({ id: graphics, height: 0, delay: 0 });
        player.playSound(sound);
    });

const glow = async (player: Player, npc: Npc): Promise<void> => {
    do {
        npc.playGraphics({ id: GLOWING.graphics, height: 0, delay: 0 });
        activeWorld.playLocationSound(npc.position, npc.instance.instanceId, GLOWING.sound, 1, GLOWING.heardWithin, GLOWING.heardWithin);
        await schedule(1);
        // Until she puts it back, or the player walks off in the middle of it
    } while (lookedInto.has(player) && player.interfaceState.chatboxWidget && npc.exists);
    lookedInto.delete(player);
};

const lookIntoBall = (player: Player, npc: Npc) =>
    execute(() => {
        lookedInto.add(player);
        void glow(player, npc);
    });

/** The incantation as Aris says it: the player's own five words, "Purchai... Aber... Gabindo... Carlem... Camerinthum". */
export const incantationText = (words: string[]): string => words.join('... ');

/** Before the quest: the fortune, up to "So how did Wally kill Delrith?". */
type StartLabel =
    | 'greet'
    | 'youngOne'
    | 'withSilver'
    | 'howOld'
    | 'crossMyPalm'
    | 'pay'
    | 'dontBelieve'
    | 'destroyCities'
    | 'killHim'
    | 'wally'
    | 'howDidWally'
    | 'again';

const startParts = (player: Player, npc: Npc, onVision: () => void): Parts<StartLabel> => {
    /** After each of her answers about Delrith: the other two questions, and how Wally did it (2009scape). */
    const askMore = (goTo: GoTo<StartLabel>, asked: StartLabel | null): DialogueTree => {
        const choices: [string, StartLabel][] = [
            ['How am I meant to fight a demon who can destroy cities?', 'destroyCities'],
            ["Okay, where is he? I'll kill him for you!", 'killHim'],
            ["Wally doesn't sound like a very heroic name.", 'wally'],
        ];
        return [
            options => [
                ...choices.filter(([, label]) => label !== asked).flatMap(([text, label]) => [text, [goTo(label)]]),
                'So how did Wally kill Delrith?',
                [goTo('howDidWally')],
            ],
        ];
    };
    return {
        greet: goTo => [
            aris => [Mood.neutral, `Hello young one. Cross my palm with silver and the future will be revealed to you.`],
            options => [
                `Ok, here you go.`,
                [goTo('pay')],
                `Who are you calling young one?!`,
                [goTo('youngOne')],
                `No, I don't believe in that stuff.`,
                [goTo('dontBelieve')],
                `With silver?`,
                [goTo('withSilver')],
            ],
        ],
        youngOne: goTo => [
            player => [Mood.angry, `Who are you calling young one?!`],
            aris => [
                Mood.quiz,
                `You have been on this world a relatively short time, at least compared to me. So do you want your fortune told or not?`,
            ],
            options => [
                `Yes, please.`,
                [player => [Mood.quiz, `Yes, please.`], goTo('crossMyPalm')],
                `No, I don't believe in that stuff.`,
                [goTo('dontBelieve')],
                `Ooh, how old are you then?`,
                [player => [Mood.neutral, `Ooh, how old are you then?`], goTo('howOld')],
            ],
        ],
        withSilver: goTo => [
            player => [Mood.confused, `With silver?`],
            // UNVERIFIED (MR-94): the question "With silver?" and her words here are 2009scape's alone. A film would settle it.
            aris => [
                Mood.neutral,
                `Oh, sorry, I forgot. With gold, I mean. They haven't used silver coins since before you were born! So, do you want your fortune told?`,
            ],
            options => [`Ok, here you go.`, [goTo('pay')], `No, I don't believe in that stuff.`, [goTo('dontBelieve')]],
        ],
        howOld: goTo => [
            aris => [Mood.quiz, `Older than you imagine.`],
            options => [
                `Believe me, I have a good imagination.`,
                [
                    player => [Mood.quiz, `Believe me, I have a good imagination.`],
                    aris => [Mood.quiz, `You seem like just the sort of person who would want their fortune told then.`],
                    options => [
                        `No, I don't believe in that stuff.`,
                        [goTo('dontBelieve')],
                        `Yes, please.`,
                        [player => [Mood.quiz, `Yes, please.`], goTo('crossMyPalm')],
                    ],
                ],
                `How do you know how old I think you are?`,
                [
                    player => [Mood.neutral, `How do you know how old I think you are?`],
                    aris => [Mood.neutral, `I have the power to know. Just as I have the power to foresee the future.`],
                    options => [
                        `Ok, what am I thinking now?`,
                        [
                            player => [Mood.neutral, `Ok, what am I thinking now?`],
                            aris => [Mood.neutral, `You are thinking that I'll never guess what you are thinking.`],
                        ],
                        `Ok, but how old are you?`,
                        [
                            player => [Mood.neutral, `Ok, but how old are you?`],
                            aris => [
                                Mood.quiz,
                                `Count the number of legs on the stools in the Blue Moon inn, and multiply that number by seven.`,
                            ],
                            player => [Mood.confused, `Er, yeah, whatever.`],
                        ],
                        `Go on then, what's my future?`,
                        [player => [Mood.neutral, `Go on then, what's my future?`], goTo('crossMyPalm')],
                    ],
                ],
                `Oh, pretty old then.`,
                [player => [Mood.laugh, `Oh, pretty old then.`], aris => [Mood.angry, `Yes I'm old! Don't rub it in.`]],
            ],
        ],
        crossMyPalm: goTo => [
            aris => [Mood.neutral, `Cross my palm with silver then.`],
            options => [
                `Ok, here you go.`,
                [goTo('pay')],
                `Oh you want me to pay. No thanks.`,
                [player => [Mood.sad, `Oh you want me to pay. No thanks.`], aris => [Mood.angry, `Go away then.`]],
            ],
        ],
        dontBelieve: () => [player => [Mood.neutral, `No, I don't believe in that stuff.`], aris => [Mood.confused, `Ok suit yourself.`]],
        pay: goTo => {
            if (coinsHeld(player) < 1) {
                return [player => [Mood.quiz, `Ok, here you go.`], player => [Mood.sad, `Oh dear. I don't have any money.`]];
            }
            return [
                player => [Mood.quiz, `Ok, here you go.`],
                execute(() => {
                    payCoins(player, 1);
                    player.getQuest(QUEST_ID).metadata.fortunePaid = true;
                }),
                useBall(player, npc, 'attaining'),
                aris => [
                    Mood.happy,
                    `Come closer, and listen carefully to what the future holds for you, as I peer into the swirling mists of the crystal ball.`,
                ],
                lookIntoBall(player, npc),
                aris => [Mood.neutral, `I can see images forming. I can see you.`],
                aris => [Mood.confused, `You are holding a very impressive looking sword. I'm sure I recognise that sword...`],
                aris => [Mood.confused, `There is a big dark shadow appearing now.`],
                useBall(player, npc, 'returning'),
                aris => [Mood.scared, `Aaargh!`],
                player => [Mood.confused, `Are you all right?`],
                aris => [Mood.scared, `It's Delrith! Delrith is coming!`],
                player => [Mood.confused, `Who's Delrith?`],
                aris => [Mood.sad, `Delrith...`],
                aris => [Mood.neutral, `Delrith is a powerful demon.`],
                aris => [Mood.scared, `Oh! I really hope he didn't see me looking at him through my crystal ball!`],
                aris => [Mood.sad, `He tried to destroy this city 150 years ago. He was stopped just in time by the great hero Wally.`],
                aris => [
                    Mood.sad,
                    `Using his magic sword Silverlight, Wally managed to trap the demon in the stone circle just south of this city.`,
                ],
                aris => [
                    Mood.shock,
                    `Ye gods! Silverlight was the sword you were holding in my vision! You are the one destined to stop the demon this time.`,
                ],
                options => [
                    'How am I meant to fight a demon who can destroy cities?',
                    [goTo('destroyCities')],
                    "Okay, where is he? I'll kill him for you!",
                    [goTo('killHim')],
                    "Wally doesn't sound like a very heroic name.",
                    [goTo('wally')],
                ],
            ];
        },
        destroyCities: goTo => [...destroyCities, ...askMore(goTo, 'destroyCities')],
        killHim: goTo => [...killHim, ...askMore(goTo, 'killHim')],
        wally: goTo => [
            player => [Mood.happy, `Wally doesn't sound a very heroic name.`],
            aris => [Mood.neutral, `Yes I know. Maybe that is why history doesn't remember him. However he was a very great hero.`],
            aris => [Mood.neutral, `Who knows how much pain and suffering Delrith would have brought forth without Wally to stop him!`],
            aris => [Mood.neutral, `It looks like you are going to need to perform similar heroics.`],
            ...askMore(goTo, 'wally'),
        ],
        howDidWally: () => [player => [Mood.quiz, `So how did Wally kill Delrith?`], execute(onVision)],
        // Paid already, the vision cut short: the questions again, without a second coin
        again: goTo => askMore(goTo, null),
    };
};

const destroyCities: DialogueTree = [
    player => [Mood.scared, `How am I meant to fight a demon who can destroy cities?!`],
    aris => [
        Mood.neutral,
        `If you face Delrith while he is still weak from being summoned, and use the correct weapon, you will not find the task too arduous.`,
    ],
    aris => [Mood.neutral, `Do not fear. If you follow the path of the great hero Wally, then you are sure to defeat the demon.`],
];

const killHim: DialogueTree = [
    player => [Mood.happy, `Okay, where is he? I'll kill him for you!`],
    aris => [Mood.laugh, `Ah, the overconfidence of the young!`],
    aris => [Mood.neutral, `Delrith can't be harmed by ordinary weapons. You must face him using the same weapon that Wally used.`],
];

/** The incantation told in full, as she tells it while the quest is new (2009scape's stage 10). */
const incantationInFull = (player: Player): DialogueTree => [
    player => [Mood.neutral, `What is the magical incantation?`],
    aris => [Mood.neutral, `Oh yes, let me think a second...`],
    aris => [Mood.happy, `Alright, I think I've got it now, it goes.... ${incantationText(incantationOf(player))}. Have you got that?`],
    player => [Mood.happy, `I think so, yes.`],
];

const whereIsSilverlight: DialogueTree = [
    player => [Mood.neutral, `Where can I find Silverlight?`],
    aris => [
        Mood.neutral,
        `Silverlight has been passed down through Wally's descendants. I believe it is currently in the care of one of the King's knights called Sir Prysin.`,
    ],
    aris => [Mood.happy, `He shouldn't be too hard to find. He lives in the royal palace in this city. Tell him Gypsy Aris sent you.`],
];

/** After the vision: what she foresees, and the questions she answers until the player sets off. */
const afterVision = (player: Player): Parts<'foresee' | 'ask'> => ({
    foresee: goTo => [
        aris => [Mood.sad, `Delrith will come forth from the stone circle again.`],
        aris => [Mood.sad, `I would imagine an evil sorcerer is already starting on the rituals to summon Delrith as we speak.`],
        goTo('ask'),
    ],
    ask: goTo => [
        options => [
            'How am I meant to fight a demon who can destroy cities?',
            [...destroyCities, goTo('ask')],
            "Okay, where is he? I'll kill him for you!",
            [...killHim, goTo('ask')],
            'What is the magical incantation?',
            [...incantationInFull(player), goTo('ask')],
            'Where can I find Silverlight?',
            [...whereIsSilverlight, goTo('ask')],
            "Okay, thanks. I'll do my best to stop the demon.",
            [
                player => [Mood.neutral, `Ok thanks. I'll do my best to stop the demon.`],
                aris => [Mood.happy, `Good luck, and may Guthix be with you!`],
            ],
        ],
    ],
});

const pressOn: DialogueTree = [player => [Mood.quiz, `Well I'd better press on with it.`], aris => [Mood.happy, `See you anon.`]];

/** Her age, from "Stop calling me that!" (the OSRS transcript; 2004scape's moods). */
const stopCallingMeThat: DialogueTree = [
    player => [Mood.angry, `Stop calling me that!`],
    aris => [Mood.laugh, `In the scheme of things you are very young.`],
    options => [
        `Ok but how old are you?`,
        [
            player => [Mood.neutral, `Ok, but how old are you?`],
            aris => [Mood.quiz, `Count the number of legs on the stools in the Blue Moon inn, and multiply that number by seven.`],
            player => [Mood.confused, `Er, yeah, whatever.`],
        ],
        `Oh if it's in the scheme of things that's ok.`,
        [
            player => [Mood.confused, `Oh if it's in the scheme of things that's ok.`],
            aris => [Mood.laugh, `You show wisdom for one so young.`],
        ],
    ],
];

/** The incantation alone, as she says it once Prysin has been found (2009scape's stages 20 and 30, capture 1843). */
const incantationAgain = (player: Player): DialogueTree => [
    player => [Mood.neutral, `What is the magical incantation?`],
    aris => [Mood.neutral, `${incantationText(incantationOf(player))}.`],
    ...pressOn,
];

const stillWorking = (player: Player): DialogueTree => [
    aris => [Mood.neutral, `Greetings. How goes thy quest?`],
    player => [Mood.happy, `I'm still working on it.`],
    aris => [Mood.happy, `Well if you need any advice I'm always here, young one.`],
    options => [
        'What is the magical incantation?',
        incantationInFull(player),
        'Where can I find Silverlight?',
        whereIsSilverlight,
        'Stop calling me that!',
        stopCallingMeThat,
        "Well I'd better press on with it.",
        pressOn,
    ],
];

const foundPrysin = (player: Player): DialogueTree => [
    aris => [Mood.neutral, `How goes the quest?`],
    player => [Mood.happy, `I found Sir Prysin. Unfortunately I haven't got the sword yet. He's made it complicated for me.`],
    aris => [Mood.neutral, `Ok, hurry, we haven't much time.`],
    options => ['What is the magical incantation?', incantationAgain(player), "Well I'd better press on with it.", pressOn],
];

const haveSword = (player: Player): DialogueTree => [
    aris => [Mood.neutral, `How goes the quest?`],
    player => [Mood.happy, `I have the sword now. I just need to kill the demon, I think.`],
    aris => [Mood.happy, `Yep, that's right.`],
    options => [
        'What is the magical incantation?',
        incantationAgain(player),
        "Well I'd better press on with it.",
        pressOn,
        'Where can I find the demon?',
        [
            player => [Mood.quiz, `Where can I find the demon?`],
            aris => [Mood.neutral, `Just head south and you should find the stone circle just outside the city gate.`],
        ],
    ],
];

const hero: DialogueTree = [
    aris => [Mood.neutral, `Greetings young one.`],
    aris => [Mood.happy, `You're a hero now. That was a good bit of demonslaying.`],
    options => [
        'How do you know I killed it?',
        [player => [Mood.confused, `How do you know I killed it?`], aris => [Mood.neutral, `You forget. I'm good at knowing things.`]],
        'Thanks.',
        [player => [Mood.neutral, `Thanks.`]],
        'Stop calling me that!',
        stopCallingMeThat,
    ],
];

/** The fortune, the vision, and what she foresees after it. */
const tellFortune = async (player: Player, npc: Npc): Promise<void> => {
    const participants = [player, { npc, key: 'aris' }];
    let vision = false;
    const paid = player.getQuest(QUEST_ID).metadata.fortunePaid === true;
    const asked = await converse(
        participants,
        startParts(player, npc, () => (vision = true)),
        paid ? 'again' : 'greet',
    );
    if (!asked || !vision) {
        return;
    }
    // Only a vision watched to its end starts the quest: an interrupted one is offered again for the asking, the
    // coin already paid
    if ((await playArisVision(player)) !== 'finished') {
        return;
    }
    setStage(player, Stage.talkedAris);
    await converse(participants, afterVision(player), 'foresee');
};

export const talkToAris: npcInteractionActionHandler = async ({ player, npc }) => {
    const stage = stageOf(player);
    if (stage === Stage.notStarted) {
        await tellFortune(player, npc);
        return;
    }
    let tree: DialogueTree;
    if (stage === 'complete') {
        tree = hero;
    } else if (stage === Stage.talkedAris) {
        tree = stillWorking(player);
    } else if (stage < Stage.silverlight) {
        tree = foundPrysin(player);
    } else {
        tree = haveSword(player);
    }
    await dialogue([player, { npc, key: 'aris' }], tree);
};
