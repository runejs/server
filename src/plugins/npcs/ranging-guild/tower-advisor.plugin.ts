import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The Ranging Guild's four tower advisors (684-687). Their talk is the OSRS wiki's Transcript:Tower Advisor (rev
 * 14962784), which Lost City 377's ranging_guild_tower.rs2 (289's) matches line for line, but for where the advice
 * changes: the transcript sends a player of Ranged 50 or lower north, 51-60 east, 61-70 south, 71 and up west (the
 * script splits below 50, 60 and 70). The level is the base level, as the script's stat_base. The moods are the
 * script's, which itself asks for its moods to be confirmed ("todo: confirm mesanims on all but the last one").
 */
const ADVICE: { upTo: number; text: string }[] = [
    {
        upTo: 50,
        text: `As you're not very skilled, so I advise you to practise on the north tower. That'll provide the best challenge for you.`,
    },
    {
        upTo: 60,
        text: `You seem to have some skill, so I advise you to practice on the east tower. That'll provide the best challenge for you.`,
    },
    {
        upTo: 70,
        text: `You appear to be fairly skilled with a bow, so I advise you to practice on the south tower. That'll provide the best challenge for you.`,
    },
    {
        upTo: 99,
        text: `Looks like you're very skilled, so I advise you to practice on the west tower. That'll provide the best challenge for you.`,
    },
];

// UNVERIFIED (NS-36): the advisors' happy face is Lost City 377's, which asks for it to be confirmed. A recording of one
// would settle it.
const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const ranged = player.skills.ranged.levelForExp;
    const advice = ADVICE.find(({ upTo }) => ranged <= upTo) ?? ADVICE[ADVICE.length - 1];
    await dialogue(
        [player, { npc, key: 'advisor' }],
        [
            player => [Mood.happy, `Hello there, what do you do here?`],
            advisor => [Mood.happy, `Hi. We are in charge of this practice area.`],
            player => [Mood.confused, `This is a practice area?`],
            advisor => [
                Mood.happy,
                `Surrounding us are four towers. Each tower contains trained archers of a different level. You'll notice it's quite a distance, so you'll need a longbow.`,
            ],
            advisor => [Mood.happy, advice.text],
        ],
    );
};

export default {
    pluginId: 'rs:tower_advisor',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: ['rs:tower_advisor', 'rs:tower_advisor:685', 'rs:tower_advisor:686', 'rs:tower_advisor:687'],
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
    ],
};
