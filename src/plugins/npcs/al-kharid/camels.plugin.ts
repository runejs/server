import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { randomBetween } from '@engine/util/rng';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Talking to a camel, which camels allow since 30 Oct 2006: the player says something about it, and it takes offence. The
 * words are the OSRS wiki's Transcript:Camel (rev 14668276), which the RS3 wiki's agrees with, and its Ugthanki's (rev 14788608). A camulet, from Enakhra's
 * Lament, lets the camels answer; the quest is not built, and nor is that.
 *
 * UNVERIFIED (MT-17): that the remark comes at once is RS3's and 2009scape's; OSRS puts a menu before it, with the camel's
 * dung in it. A recording from November 2006 would settle it, and the remark's face, which no source gives.
 */
const CAMELS = ['rs:camel', 'rs:al_the_camel', 'rs:elly_the_camel', 'rs:ollie_the_camel', 'rs:cam_the_camel', 'rs:ugthanki'];

const REMARKS = [
    `Mmm... looks like that camel would make a nice kebab.`,
    `If I go near that camel, it'll probably bite my hand off.`,
    `I wonder if that camel has fleas...`,
];
const OFFENCE = [
    `The camel tries to stamp on your foot, but you pull it back quickly.`,
    `The camel turns its head and glares at you.`,
    `The camel spits at you, and you jump back hurriedly.`,
];

const oneOf = (lines: string[]): string => lines[randomBetween(0, lines.length - 1)];

const talk: npcInteractionActionHandler = async ({ player }) => {
    const remark = oneOf(REMARKS);
    if (await dialogue([player], [player => [Mood.neutral, remark]])) {
        player.sendMessage(oneOf(OFFENCE));
    }
};

export default {
    pluginId: 'rs:camels',
    hooks: [{ type: 'npc_interaction', npcs: CAMELS, options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk }],
};
