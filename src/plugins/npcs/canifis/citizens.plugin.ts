import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import { plainTalk } from '@plugins/npcs/talk/plain-talk';
import { Mood } from '@plugins/quests/mesanim';

/** The men and women of Canifis, each a werewolf underneath (the config's `transforms`). */
export const CANIFIS_CITIZENS = ['rs:man:1024', 'rs:man:1025', 'rs:man:1026', 'rs:woman:1027', 'rs:woman:1028', 'rs:woman:1029'];

/**
 * What they say to a human, one of ten at random, and they speak first: the OSRS wiki's Transcript:Boris and its nineteen neighbours', the
 * same in Lost City 377's canafis_citizen.rs2, whose moods are used. What they say to the wearer of a Ring of Charos comes with the ring
 * (Creature of Fenkenstrain).
 */
const SNUBS: readonly DialogueTree[] = [
    [npc => [Mood.angry, `If I were as ugly as you I would not dare to show my face in public!`]],
    [npc => [Mood.angry, `Out of my way, punk.`]],
    [
        npc => [Mood.angry, `Hmm... you smell strange...`],
        player => [Mood.quiz, `Strange how?`],
        npc => [Mood.angry, `Like a human!`],
        player => [Mood.shock, `Oh! Er... I just ate one is why!`],
    ],
    [npc => [Mood.angry, `Leave me alone.`]],
    [npc => [Mood.angry, `Don't talk to me again if you value your life!`]],
    [npc => [Mood.angry, `Get lost!`]],
    [npc => [Mood.angry, `I don't have anything to give you so leave me alone, mendicant.`]],
    [npc => [Mood.angry, `Have you no manners?`]],
    [npc => [Mood.angry, `I don't have time for this right now.`]],
    [npc => [Mood.angry, `I have no interest in talking to a pathetic meat bag like yourself.`]],
];

export default {
    pluginId: 'rs:canifis_citizens',
    hooks: [plainTalk(CANIFIS_CITIZENS, () => SNUBS[randomBetween(0, SNUBS.length - 1)])],
} as ContentPlugin;
