import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { hitpointsOf, maxHitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { MONKS } from '@plugins/npcs/talk/common-kinds';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The monastery west of Edgeville: Abbot Langley, the order he lets the devout into, and the two ladders to its upper
 * floor, which only the order may climb. The words are the OSRS wiki's Transcript:Abbot Langley (rev 15324395); the moods,
 * the level he asks for and what the ladders say without him by are Lost City 377's abbot_langley.rs2 and
 * prayer_guild.rs2. His treasure trail lines are not built, and spirit shields came after 2006.
 */
const ABBOT = 'rs:abbot_langley';
const LADDER = 'rs:object/2641';
const DEVOUT_LEVEL = 31;
/** How far from the ladder someone still sees who climbs it. */
const IN_SIGHT = 5;
const CLIMB_UP = 828;

/** Whether the player is of the order: once they are, for good, whatever becomes of their prayer. */
export const isOfTheOrder = (player: Player): boolean => player.savedMetadata.monasteryOrder === true;

/** Asking to join: he takes those of level 31 Prayer, of their own and not from a potion. */
const askToJoin = (player: Player): DialogueTree => [
    options => [
        `Well can I join your order?`,
        [
            player => [Mood.neutral, `Well can I join your order?`],
            ...(player.skills.prayer.levelForExp < DEVOUT_LEVEL
                ? [
                      abbot => [Mood.neutral, `No. I am sorry, but I feel you are not devout enough.`],
                      execute(() => player.sendMessage(`You need a prayer level of ${DEVOUT_LEVEL} to join the order.`)),
                  ]
                : [
                      execute(() => (player.savedMetadata.monasteryOrder = true)),
                      abbot => [Mood.happy, `Ok, I see you are someone suitable for our order. You may join.`],
                  ]),
        ],
        `Oh, sorry.`,
        [player => [Mood.sad, `Oh, sorry.`]],
    ],
];

/** Four hitpoints and 12% of the player's level (stat_heal 4, 12), no higher than it. */
const heal = (player: Player): void => {
    const most = maxHitpointsOf(player);
    const now = hitpointsOf(player);
    setHitpoints(player, Math.max(now, Math.min(most, now + 4 + Math.floor((most * 12) / 100))));
};

const talkToAbbot: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'abbot' }],
        [
            abbot => [Mood.quiz, `Greetings traveller.`],
            options => [
                `Can you heal me? I'm injured.`,
                [
                    player => [Mood.happy, `Can you heal me? I'm injured.`],
                    abbot => [Mood.quiz, `Ok.`],
                    execute(() => heal(player)),
                    text => `Abbot Langley places his hands on your head.\nYou feel a little better.`,
                ],
                `Isn't this place built a bit out of the way?`,
                [
                    player => [Mood.quiz, `Isn't this place built a bit out of the way?`],
                    abbot => [
                        Mood.neutral,
                        `We like it that way actually! We get disturbed less. We still get rather a large amount of travellers looking for sanctuary and healing here as it is!`,
                    ],
                ],
                ...(isOfTheOrder(player)
                    ? []
                    : [
                          `How do I get further into the monastery?`,
                          [
                              player => [Mood.happy, `How do I get further into the monastery?`],
                              abbot => [
                                  Mood.quiz,
                                  `I'm sorry but only members of our order are allowed in the second level of the monastery.`,
                              ],
                              ...askToJoin(player),
                          ],
                      ]),
            ],
        ],
    );
};

const inSight = (player: Player, keys: string[]): Npc | undefined =>
    activeWorld
        .findNearbyNpcs(player.position, IN_SIGHT, player.instance.instanceId)
        .find(npc => keys.includes(npc.key) && npc.position.level === player.position.level);

const climb: objectInteractionActionHandler = async ({ player }) => {
    if (isOfTheOrder(player)) {
        player.playAnimation(CLIMB_UP);
        await player.delayManager.scriptDelay(0);
        player.teleport(player.position.copy().setLevel(player.position.level + 1));
        return;
    }
    const abbot = inSight(player, [ABBOT]);
    const monk = inSight(player, MONKS);
    if (abbot) {
        await dialogue(
            [player, { npc: abbot, key: 'abbot' }],
            [abbot => [Mood.neutral, `Only members of our order can go up there.`], ...askToJoin(player)],
        );
    } else if (monk) {
        await dialogue(
            [player, { npc: monk, key: 'monk' }],
            [
                monk => [
                    Mood.neutral,
                    `You'll need to talk to Abbot Langley about that. He's usually to be found walking the halls of the monastery.`,
                ],
            ],
        );
    } else {
        await dialogue([player], [text => `A nearby monk glares at you. Maybe you should talk to him before climbing the ladder.`]);
    }
};

export default {
    pluginId: 'rs:edgeville_monastery',
    hooks: [
        { type: 'npc_interaction', npcs: ABBOT, options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talkToAbbot },
        {
            type: 'object_interaction',
            objectIds: LADDER,
            options: 'climb-up',
            walkTo: true,
            handler: climb,
        },
    ],
} as ContentPlugin;
