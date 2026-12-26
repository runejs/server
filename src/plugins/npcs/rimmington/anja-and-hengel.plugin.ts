import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Anja and Hengel, at home in Rimmington since 26 Sep 2005, and not expecting company. The words are the OSRS wiki's
 * Transcript:Anja (rev 15320542) and Transcript:Hengel (rev 14328648), the faces 2009scape's (community).
 */
const ANJA = 'rs:anja';
const HENGEL = 'rs:hengel';
const SCREAMS: Record<string, string> = { [ANJA]: 'Eeeek!', [HENGEL]: 'Aaaarrgh!' };
/** How far the other of the two takes fright too. */
const AT_HOME = 10;

const RELUCTANCE = [`Do you REALLY need it?`, `Er...`, `I don't have much on me...`, `I don't know...`];
const BEGGING = [
    `<col=800000>(beg beg beg beg beg beg)</col>`,
    `I promise I'll stop bothering you!`,
    `Pleeease!`,
    `Pwetty pleathe wiv thugar on top!`,
];
const oneOf = (lines: string[]): string => lines[randomBetween(0, lines.length - 1)];

const threatened = (npc: Npc): void => {
    npc.say(SCREAMS[npc.key]);
    const other = npc.key === ANJA ? HENGEL : ANJA;
    activeWorld
        .findNearbyNpcs(npc.position, AT_HOME * 2 + 1, npc.instance.instanceId)
        .find(({ key }) => key === other)
        ?.say(SCREAMS[other]);
};

const talkToAnja: npcInteractionActionHandler = async ({ player, npc }) => {
    const [reluctance, begging] = [oneOf(RELUCTANCE), oneOf(BEGGING)];
    const madam = player.appearance.gender === 1;
    await dialogue(
        [player, { npc, key: 'anja' }],
        [
            player => [Mood.neutral, `Hello.`],
            anja => [Mood.quiz, `Hello ${madam ? 'madam' : 'sir'}. What are you doing in my house?`],
            options => [
                `I'm just wandering around.`,
                [
                    player => [Mood.neutral, `I'm just wandering around.`],
                    anja => [Mood.neutral, `Oh dear, are you lost?`],
                    options => [
                        `Yes, I'm lost.`,
                        [
                            player => [Mood.neutral, `Yes, I'm lost.`],
                            anja => [
                                Mood.happy,
                                `Okay, just walk north-east when you leave this house, and soon you'll reach the big city of Falador.`,
                            ],
                            player => [Mood.happy, `Thanks a lot.`],
                        ],
                        `No, I know where I am.`,
                        [
                            player => [Mood.neutral, `No, I know where I am.`],
                            anja => [Mood.quiz, `Oh? Well, would you mind wandering somewhere else? This is my house.`],
                            player => [Mood.neutral, `Meh!`],
                        ],
                    ],
                ],
                `I was hoping you'd give me some free stuff.`,
                [
                    player => [Mood.neutral, `I was hoping you'd give me some free stuff.`],
                    anja => [Mood.neutral, reluctance],
                    player => [Mood.quiz, begging],
                    anja => [Mood.neutral, `Oh, alright. Here you go.`],
                    execute(() => player.giveItem({ itemId: gameId('rs:coins'), amount: randomBetween(1, 3) })),
                ],
                `I've come to kill you.`,
                [player => [Mood.angry, `I've come to kill you.`], execute(() => threatened(npc))],
            ],
        ],
    );
};

const talkToHengel: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'hengel' }],
        [
            player => [Mood.neutral, `Hello.`],
            hengel => [Mood.quiz, `What are you doing here?`],
            options => [
                `I'm just wandering around.`,
                [
                    player => [Mood.neutral, `I'm just wandering around.`],
                    hengel => [Mood.quiz, `You do realise you're wandering around in my house?`],
                    player => [Mood.neutral, `Yep.`],
                    hengel => [Mood.angry, `Well please get out!`],
                    player => [Mood.neutral, `Sheesh, keep your wig on!`],
                ],
                `I was hoping you'd give me some free stuff.`,
                [
                    player => [Mood.neutral, `I was hoping you'd give me some free stuff.`],
                    hengel => [Mood.angry, `No, I jolly well wouldn't! Get out of my house!`],
                    player => [Mood.neutral, `Meanie!`],
                ],
                `I've come to kill you.`,
                [player => [Mood.angry, `I've come to kill you.`], execute(() => threatened(npc))],
            ],
        ],
    );
};

export default {
    pluginId: 'rs:anja_and_hengel',
    hooks: [
        { type: 'npc_interaction', npcs: ANJA, options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talkToAnja },
        { type: 'npc_interaction', npcs: HENGEL, options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talkToHengel },
    ],
};
