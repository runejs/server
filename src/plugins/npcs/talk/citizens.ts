import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { turnOn } from '@plugins/combat/core/turn-on';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';

/**
 * What a man or a woman in the street says: one of 23 conversations, at random, each opened by the player's "Hello,
 * how's it going?". The OSRS wiki's Transcript:Man and Transcript:Woman (the same lines), which Lost City 377's
 * `_citizen` script has too (its moods are used); where the two differ, OSRS's words,
 * but where RuneScape's wiki has Lost City's as well ("flier").
 */
export const citizenTalk = (player: Player, npc: Npc): DialogueTree[] => {
    const trade: DialogueTree = [
        npc => [
            Mood.neutral,
            `No, I have nothing I wish to get rid of. If you want to do some trading, there are plenty of shops and market stalls around though.`,
        ],
    ];
    const quest: DialogueTree = [npc => [Mood.neutral, `I'm sorry I can't help you there.`]];
    const enemies: DialogueTree = [npc => [Mood.neutral, `I've heard there are many fearsome creatures that dwell under the ground...`]];
    return [
        [
            npc => [Mood.neutral, `Not too bad, but I'm a little worried about the increase of goblins these days.`],
            player => [Mood.happy, `Don't worry, I'll kill them.`],
        ],
        [
            npc => [Mood.neutral, `How can I help you?`],
            options => [
                `Do you want to trade?`,
                [player => [Mood.neutral, `Do you want to trade?`], ...trade],
                `I'm in search of a quest.`,
                [player => [Mood.happy, `I'm in search of a quest.`], ...quest],
                `I'm in search of enemies to kill.`,
                [player => [Mood.neutral, `I'm in search of enemies to kill.`], ...enemies],
            ],
        ],
        [npc => [Mood.angry, `Get out of my way, I'm in a hurry!`]],
        [npc => [Mood.happy, `I'm fine, how are you?`], player => [Mood.happy, `Very well thank you.`]],
        [npc => [Mood.happy, `Hello there! Nice weather we've been having.`]],
        [npc => [Mood.happy, `I'm very well thank you.`]],
        [
            npc => [Mood.confused, `Who are you?`],
            player => [Mood.happy, `I'm a bold adventurer.`],
            npc => [Mood.happy, `Ah, a very noble profession.`],
        ],
        [npc => [Mood.confused, `Do I know you? I'm in a hurry!`]],
        [npc => [Mood.neutral, `I think we need a new king. The one we've got isn't very good.`]],
        [npc => [Mood.happy, `Not too bad thanks.`]],
        [npc => [Mood.angry, `Are you asking for a fight?`], execute(() => turnOn(npc, player))],
        [npc => [Mood.neutral, `I'm busy right now.`]],
        [npc => [Mood.happy, `Hello.`]],
        [npc => [Mood.angry, `None of your business.`]],
        [player => [Mood.neutral, `Do you wish to trade?`], ...trade],
        [player => [Mood.happy, `I'm in search of a quest.`], ...quest],
        [player => [Mood.neutral, `I'm in search of enemies to kill.`], ...enemies],
        [npc => [Mood.angry, `No I don't have any spare change.`]],
        [npc => [Mood.neutral, `I'm a little worried - I've heard there's lots of people going about, killing citizens at random.`]],
        [npc => [Mood.angry, `No, I don't want to buy anything!`]],
        [npc => [Mood.neutral, `That is classified information.`]],
        [execute(() => giveOrDrop(player, { itemId: gameId('rs:flier'), amount: 1 })), npc => [Mood.happy, `Have this flier...`]],
        [npc => [Mood.happy, `Yo, wassup!`]],
    ];
};

/** East Ardougne's people, who say all of that and one thing more. */
export const EAST_ARDOUGNE_CITIZENS = ['rs:man:24', 'rs:woman:25'];

/**
 * What the people of East Ardougne may say: the common 23, and their own of their king, which the OSRS wiki's Transcript:Woman (East
 * Ardougne) and Lost City 377's man_east_ardougne.rs2 both have. The transcript's other lines, of the plague, are not in Lost City's.
 */
export const eastArdougneTalk = (player: Player, npc: Npc): DialogueTree[] => [
    ...citizenTalk(player, npc),
    [npc => [Mood.happy, `I like our king, he's keeping the poor and infected away from us decent folk.`]],
];

/**
 * The man with the walking stick by Karamja's volcano (Jagex's man4_for_musa_point), who speaks without being greeted: both games' transcripts of Man.
 *
 * UNVERIFIED (RT-2): that he says it in 2006, as the transcripts prove August 2007 or before, though the button he misses came on 27 September 2006;
 * and his faces, which are ours. A film of him would settle it.
 */
export const LOST_ON_KARAMJA = 'rs:man:2675';
export const lostOnKaramja: DialogueTree[] = [
    [npc => [Mood.shock, `Molten lava! MOLTEN LAVA!`]],
    [npc => [Mood.shock, `Snakes! Snakes! Ohhhh, there are snakes!`]],
    [npc => [Mood.sad, `Why don't I have a 'Teleport Home to Lumbridge' button like everyone else?`]],
    [npc => [Mood.sad, `Too many monkeys - I can't stand it!`]],
    [npc => [Mood.sad, `I should have stayed in Port Sarim.`]],
    [npc => [Mood.sad, `So... many... trees...`]],
    [npc => [Mood.sad, `I can't take the heat!`]],
];

/**
 * The common men and women of the towns: every Man and Woman the cache gives Talk-to, by id, but for those who have words of their own: Avan
 * (663, Family Crest), the one lost on Karamja, East and West Ardougne's, Canifis's, and the man who keeps its bridge (1037), who stands nowhere.
 */
export const CITIZENS = [
    'rs:man',
    'rs:man:0',
    'rs:man:1',
    'rs:man:726',
    'rs:man:727',
    'rs:man:730',
    'rs:man:1086',
    'rs:man:3223',
    'rs:man:3224',
    'rs:man:3225',
    'rs:man:3915',
    'rs:woman',
    'rs:woman:5',
    'rs:woman:6',
    'rs:woman:2776',
    'rs:woman:3226',
    'rs:woman:3227',
];
