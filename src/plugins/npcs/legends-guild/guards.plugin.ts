import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { onDoorAxis, walkThroughDoubleDoor } from '@plugins/objects/doors/walk-through-door';
import { npcNear } from '@plugins/quests/fight-arena/stages';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The two guards before the Legends' Guild, and the gates they keep, as they are to whoever has not begun Legends' Quest: Lost City 377's
 * legends_guard.rs2 and legends_gate.rs2. The quest itself, and what the guards say of it to one who may go on it, come with it.
 */
const GUARDS = ['rs:legends_guard', 'rs:legends_guard:399'];
const GATES = { left: 2391, right: 2392, leftOpen: 1562, rightOpen: 1563 };
const GATE_SOUND = 'rs:sound/grate_open';
/** They wander, and one of them is always within this many tiles of the gates. */
const GUARD_WITHIN = 14;
const QUEST_POINTS = 107;
/** p_delay(1) */
const APPROACHES_TICKS = 2;

const NEEDED: [quest: string, name: string][] = [
    ['rs:heroes_quest', `Heroes' Quest`],
    ['rs:family_crest', `Family Crest`],
    ['rs:shilo_village', `Shilo Village`],
    ['rs:underground_pass', `Underground Pass`],
    ['rs:waterfall_quest', `Waterfall Quest`],
];

const missingPoints = (player: Player): string => {
    const missing = QUEST_POINTS - player.getQuestPoints();
    return missing === 1 ? 'one more quest point' : `${missing} more quest points`;
};

const missingQuests = (player: Player): string => {
    const names = NEEDED.filter(([quest]) => !player.hasQuestRequirement(quest)).map(([, name]) => name);
    return names.length === 1
        ? `Just one: ${names[0]}.`
        : `Well, you'll need to complete the following quests: ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}.`;
};

/** What a guard says to one who asks. Each answer leads on to the next questions, as in the game. */
const guardsTalk = (player: Player, marchesOff: () => void): DialogueTree => {
    const sir = player.appearance.gender === 0 ? 'sir' : `ma'am`;
    const hasPoints = player.getQuestPoints() >= QUEST_POINTS;

    const eligible: DialogueTree = [
        player => [Mood.neutral, `Can I go on the quest?`],
        text => `The guard gets out a scroll of paper and starts looking through it.`,
        guard => [
            Mood.sad,
            `I'm very sorry but you need to complete more quests before you can go on this quest.${
                hasPoints
                    ? ''
                    : ` Additionally you need to gain ${missingPoints(player)}. They don't call it the Legends Guild for nothing you know!`
            }`,
        ],
        options => [
            `Which quests do I need to complete?`,
            [
                player => [Mood.neutral, `Which quests do I need to complete?`],
                guard => [Mood.neutral, missingQuests(player)],
                guard => [
                    Mood.neutral,
                    hasPoints ? `You already have enough quest points.` : `You also need a total of ${QUEST_POINTS} quest points.`,
                ],
                guard => [
                    Mood.neutral,
                    `They don't call it the Legends Guild for nothing you know! Best of luck if you intend to become a member!`,
                ],
            ],
            `Ok thanks.`,
            [
                player => [Mood.neutral, `Ok, thanks.`],
                guard => [Mood.neutral, `That's no problem... Best of luck if you intend to become a member!`],
            ],
        ],
    ];
    const whatQuest: DialogueTree = [
        player => [Mood.neutral, `What kind of quest is it?`],
        guard => [
            Mood.neutral,
            `Well, to be honest ${sir}, I'm not really sure. You'll need to talk to Grand Vizier Erkle to find that out.`,
        ],
        options => [
            `Can I go on the quest?`,
            eligible,
            `Thanks for your help.`,
            [
                player => [Mood.neutral, `Thanks for your help.`],
                guard => [Mood.neutral, `You're welcome...`],
                // Lost City has this line after this answer alone, with its capital
                execute(marchesOff),
            ],
        ],
    ];
    const whatPlace: DialogueTree = [
        player => [Mood.neutral, `What is this place?`],
        guard => [Mood.neutral, `This is the Legends Guild, ${sir}!`],
        guard => [Mood.neutral, `Legendary RuneScape citizens are invited on a quest in order to become members of the guild.`],
        options => [`Can I go on the quest?`, eligible, `What kind of quest is it?`, whatQuest],
    ];
    const whoIsInCharge: DialogueTree = [
        player => [Mood.neutral, `Can I speak to someone in charge?`],
        guard => [
            Mood.neutral,
            `Well ${sir}, Radimus Erkle is the Grand Vizier of the Legends Guild. He's a very busy man. And he'll only talk to those people eligible for the quest.`,
        ],
        options => [`Can I go on the quest?`, eligible, `What kind of quest is it?`, whatQuest],
    ];
    return [
        guard => [Mood.neutral, `Yes ${sir}, how can I help you?`],
        options => [
            `What is this place?`,
            whatPlace,
            `How do I get in here?`,
            [
                player => [Mood.quiz, `How do I get in here?`],
                guard => [Mood.neutral, `Well ${sir}, you'll need to be a legendary citizen of RuneScape.`],
                guard => [
                    Mood.neutral,
                    `If you want to use the Legends Hall, you'll be invited to complete a quest. Once you have completed that quest, you'll be a fully fledged member of the Guild.`,
                ],
                options => [
                    `What is this place?`,
                    whatPlace,
                    `Can I speak to someone in charge?`,
                    whoIsInCharge,
                    `Can I go on the quest?`,
                    eligible,
                ],
            ],
            `Can I speak to someone in charge?`,
            whoIsInCharge,
            `It's ok thanks.`,
            [player => [Mood.neutral, `It's ok thanks.`], guard => [Mood.neutral, `Very well ${sir}!`]],
        ],
    ];
};

const talkWithGuard = (player: Player, npc: Npc): Promise<boolean> =>
    dialogue(
        [player, { npc, key: 'guard' }],
        guardsTalk(player, () => player.sendMessage('The Guard marches off on patrol again.')),
    );

const talkToGuard = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    player.sendMessage('You approach a nearby guard...');
    await player.delayManager.applyDelay(APPROACHES_TICKS);
    await talkWithGuard(player, npc);
};

/** Out is free; either way a guard comes up. */
const openGate = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (!onDoorAxis(player, object)) {
        await walkThroughDoubleDoor(player, object, GATES, false, GATE_SOUND);
    }
    const guard = GUARDS.map(key => npcNear(player, key, GUARD_WITHIN)).find(Boolean);
    if (!guard) {
        return;
    }
    player.sendMessage('A nearby guard approaches you...');
    await player.delayManager.applyDelay(APPROACHES_TICKS);
    await talkWithGuard(player, guard);
};

export default {
    pluginId: 'rs:legends_guild_guards',
    hooks: [
        { type: 'npc_interaction', npcs: GUARDS, options: 'talk-to', walkTo: true, priority: -20, mayPass: true, handler: talkToGuard },
        { type: 'object_interaction', objectIds: [GATES.left, GATES.right], options: 'open', walkTo: true, handler: openGate },
        {
            type: 'object_interaction',
            objectIds: [GATES.left, GATES.right],
            options: 'search',
            walkTo: true,
            handler: ({ player }: ObjectInteractionAction) => player.sendMessage('These gates seem to be made of pure mithril!'),
        },
    ],
} satisfies ContentPlugin;
