import { questProgressOf, questStageReached } from '@engine/action/hook/hook-filters';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { type DialogueTree, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { standsFor } from '@engine/world/script-length';
import { isDying } from '@plugins/combat/core/combat-state';
import { freeTileAround } from '@plugins/combat/core/squares';
import { turnOn } from '@plugins/combat/core/turn-on';
import { QUEST_ID as JUNGLE_POTION } from '@plugins/quests/jungle-potion/stages';
import { Mood } from '@plugins/quests/mesanim';
import { SMOKE_SOUND, puffOfSmoke } from '@plugins/random-events/core/smoke';
import { plainTalk } from '../talk/plain-talk';

/**
 * Mosol Rei, who keeps the undead from getting out of Shilo Village, to somebody who has not begun its quest: Lost City 377's mosol_rei.rs2. Asked what
 * danger there is, he is answered by the undead themselves, one to three of them. To take his belt to Trufitus is the quest's to offer.
 */
const UNDEAD = ['rs:undead_one', 'rs:undead_one:503', 'rs:undead_one:504', 'rs:undead_one:505'];
const MOST_UNDEAD = 3;
const UNDEAD_COME_WITHIN = 4;
const UNDEAD_STAY = standsFor(200);
/** One of the first four in five; the fifth says nothing. */
const CRIES = [
    'You cannot escape me, prepare to die.',
    'Prepare to go to the other side!',
    'Soon you will be undead!',
    'Rahhhhh! OOoohhhhhh!',
];
const oneOf = <T>(all: readonly T[], outOf = all.length): T | undefined => all[Math.floor(random() * outOf)];

const undeadCome = async (player: Player, mosol: Npc): Promise<void> => {
    mosol.say('Arrggghhh, here are some now!');
    player.sendMessage('Mosol Rei: Arrggghhh, here are some now!');
    const { instance } = player;
    const count = 1 + Math.floor(random() * MOST_UNDEAD);
    for (let n = 0; n < count; n++) {
        const at = freeTileAround(player, player.position, 1, UNDEAD_COME_WITHIN);
        if (!at) {
            return;
        }
        const undead = await activeWorld.spawnNpc(oneOf(UNDEAD)!, at, 'SOUTH', 0, instance, { respawn: false });
        player.playSound(SMOKE_SOUND.comes);
        puffOfSmoke(instance, at);
        turnOn(undead, player);
        const cry = oneOf(CRIES, CRIES.length + 1);
        if (cry) {
            undead.say(cry);
        }
        void activeWorld.ticks(UNDEAD_STAY).then(() => {
            if (undead.exists && !isDying(undead)) {
                undead.despawn();
            }
        });
    }
};

const THANKS = `Ok. Thanks for your help.`;
const DANGER = `What danger is there around here?`;
const WHY_UNDEAD = `Why are the undead here?`;
const WHAT_CAN_WE = `What can we do?`;
const SHAMAN = `I'll go to see the Shaman.`;
const SORRY = `Oh, ok, sorry for bothering you.`;
const WHO_KNOWS = `Maybe you know someone who does know something?`;

const mosolTalks = (player: Player, mosol: Npc): DialogueTree => {
    const thanks: DialogueTree = [player => [Mood.neutral, THANKS], npc => [Mood.neutral, `You're welcome Bwana, good luck.`]];
    const sorry: DialogueTree = [
        player => [Mood.neutral, `Oh, Ok, sorry for bothering you.`],
        npc => [Mood.neutral, `Ok, perhaps you'd like to be on your way now?`],
    ];
    const danger: DialogueTree = [
        player => [Mood.happy, DANGER],
        npc => [Mood.neutral, `Can you not see Bwana? This whole area is infested with the living dead.`],
        execute(() => undeadCome(player, mosol)),
    ];
    const shaman: DialogueTree = [
        player => [Mood.neutral, SHAMAN],
        npc => [
            Mood.neutral,
            `Well, that would be helpful Bwana. If you're sure you want to go, you can take a Wampum belt to him for me. It will give the Shaman, Trufitus the story of our problems down here. Are you sure you want to go?`,
        ],
        options => [
            `Errr, I'm having second thoughts now.`,
            [
                player => [Mood.neutral, `Errr, I'm having second thoughts now.`],
                npc => [Mood.neutral, `That's Ok Bwana, it's a big responsibility. Come back and see me if you change your mind.`],
            ],
            THANKS,
            thanks,
        ],
    ];
    const whoKnows: DialogueTree = [
        player => [Mood.neutral, WHO_KNOWS],
        npc => [
            Mood.neutral,
            `My guess is that this has something to do with the legend of Rashiliyia. But you need to speak to the Shaman in 'Tai Bwo Wannai' village to get more details about that.`,
        ],
        npc => [Mood.neutral, `I really have to fight these undead now Bwana, before they take over the world!`],
        options => [SORRY, sorry, SHAMAN, [leadTo(() => shaman)], THANKS, thanks],
    ];
    const legend: DialogueTree = [
        player => [Mood.neutral, `Legend you say?`],
        npc => [Mood.angry, `Yes.... I said it is a legend that I know nothing about.`],
        options => [
            SORRY,
            sorry,
            `Oh come on, you must know something.`,
            [
                player => [Mood.neutral, `Oh come on, you must know something?`],
                text => `Mosol lowers his head in deep concentration.`,
                npc => [Mood.neutral, `Well, let me think now...`],
                text => `He scratches his head...`,
                npc => [Mood.neutral, `Hmmm, there was something I think that might help...`],
                text => `Mosol strains to remember something...`,
                npc => [Mood.neutral, `Nope, sorry. It's gone.`],
                options => [WHO_KNOWS, [leadTo(() => whoKnows)], `Oh, Ok, sorry for bothering you.`, sorry, THANKS, thanks],
            ],
            WHO_KNOWS,
            [leadTo(() => whoKnows)],
            THANKS,
            thanks,
        ],
    ];
    const whyUndead: DialogueTree = [
        player => [Mood.neutral, WHY_UNDEAD],
        npc => [
            Mood.neutral,
            `Rashiliyia! The Queen of the undead has risen! She is the mother of the undead creatures that roam this land. But alas I know nothing of the legend that surrounds her.`,
        ],
        options => [
            `Legend you say?`,
            [leadTo(() => legend)],
            `I don't think this is something I can help with at the moment.`,
            [
                player => [Mood.neutral, `Sorry, but I don't think this is something that I can help with at the moment!`],
                npc => [Mood.neutral, `Ok, I understand Bwana! You may as well be on your way then.`],
            ],
            THANKS,
            thanks,
        ],
    ];
    const canHelp: DialogueTree = [
        player => [Mood.happy, `Can I help in any way?`],
        npc => [
            Mood.neutral,
            `I don't think so Bwana, but you may want to consult with Trufitus the Shaman in Tai Bwo Wannai village, he may have some information which could help.`,
        ],
        options => [
            WHY_UNDEAD,
            [leadTo(() => whyUndead)],
            WHAT_CAN_WE,
            [leadTo(() => whatCanWe)],
            SHAMAN,
            [leadTo(() => shaman)],
            THANKS,
            thanks,
        ],
    ];
    const whatCanWe: DialogueTree = [
        player => [Mood.happy, WHAT_CAN_WE],
        npc => [
            Mood.neutral,
            `We're doing all we can to keep the undead at bay. The village is covered in a deadly green mist. If you go into the village, a terrible sickness will befall you.`,
        ],
        npc => [
            Mood.neutral,
            `And the undead are even stronger beyond the gates. My guess is that it has something to do with the Legend of Rashiliyia.`,
        ],
        npc => [
            Mood.neutral,
            `But you would need to talk to the Shaman in Tai Bwo Wannai village to get more details about that. I really have to go now and fight these undead.`,
        ],
        options => [
            WHY_UNDEAD,
            [leadTo(() => whyUndead)],
            WHAT_CAN_WE,
            [leadTo(() => whatCanWe)],
            `Can I help in any way?`,
            [leadTo(() => canHelp)],
            SHAMAN,
            [leadTo(() => shaman)],
            THANKS,
            thanks,
        ],
    ];
    return [
        text => `Mosol seems to be looking around very cautiously. He jumps a little when you approach and talk to him.`,
        npc => [Mood.neutral, `Run! Run for your life! Save yourself! I'll keep them back as long as I can...`],
        options => [
            `Why do I need to run?`,
            [
                player => [Mood.happy, `Why do I need to run?`],
                npc => [Mood.neutral, `Your very life is in danger. Rashiliyia has returned and we are all doomed.`],
                options => [
                    `Rashiliyia? Who is she?`,
                    [
                        player => [Mood.happy, `Rashiliyia? Who is she?`],
                        npc => [
                            Mood.neutral,
                            `Rashiliyia is the Queen of the dead. She has returned and has brought a plague of undead with her. They now occupy our village and we have them trapped. I warn people like yourself to stay away.`,
                        ],
                        options => [
                            WHAT_CAN_WE,
                            [leadTo(() => whatCanWe)],
                            `Uh, it sounds nasty, just the kind of thing I want to avoid.`,
                            [
                                player => [Mood.happy, `Uh, it sounds nasty, just the kind of thing I want to avoid!`],
                                npc => [
                                    Mood.sad,
                                    `Quite right, Bwana, please make all haste! Before your spine turns to water as we speak.`,
                                ],
                            ],
                            THANKS,
                            thanks,
                        ],
                    ],
                    DANGER,
                    [leadTo(() => danger)],
                    THANKS,
                    thanks,
                ],
            ],
            `Yeah... Ok, I'm running!`,
            [player => [Mood.happy, `Yeah... Ok, I'm running!`], npc => [Mood.neutral, `God speed to you my friend.`]],
            `Who are you?`,
            [
                player => [Mood.happy, `Who are you?`],
                npc => [
                    Mood.neutral,
                    `I am Mosol Rei, I am a Jungle Warrior. I used to live in this village, but it is too dangerous for you to stay around here.`,
                ],
                options => [
                    `Mosol Rei, that's a nice name.`,
                    [
                        player => [Mood.happy, `Mosol Rei, that's a nice name.`],
                        text => `Mosol looks at you and shakes his head in bewilderment.`,
                        npc => [Mood.quiz, `Thanks, but you really should leave.`],
                    ],
                    DANGER,
                    [leadTo(() => danger)],
                    THANKS,
                    thanks,
                ],
            ],
            THANKS,
            thanks,
        ],
    ];
};

const NOT_YET: DialogueTree = [
    npc => [
        Mood.neutral,
        `Sorry Bwana, I cannot help you at this time. Go and talk to Trufitus at Tai Bwo Wannai, I believe he needs some help.`,
    ],
];

export default {
    pluginId: 'rs:before_shilo_village',
    hooks: [
        plainTalk('rs:mosol_rei', (player, npc) =>
            questStageReached(questProgressOf(player, JUNGLE_POTION), 'complete') ? mosolTalks(player, npc) : NOT_YET,
        ),
    ],
} satisfies ContentPlugin;
