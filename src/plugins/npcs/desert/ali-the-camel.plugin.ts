import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The two camels in the south of Pollnivneach (4 April 2005), whom nobody will pet: one of four remarks, which they answer
 * to a player who wears a camulet and so understands them (the OSRS wiki's Ali the Camel and its transcript).
 *
 * UNVERIFIED (OO-10): the faces, neutral here. A recording of one petted would settle them.
 */
const CAMULET = 'rs:camulet';
const REMARKS = [
    [
        `That beast would probably bite my fingers off if I tried to pet it.`,
        `If you want me to bite your fingers off, you're going the right way about it!`,
    ],
    [`I'm not going to pet that! It will probably bite my hand off, that filthy beast.`, `Watch who you're calling a filthy beast, human.`],
    [`Mmmm... you'd make a tasty kebab.`, `And you'd make an excellent spit bucket! Pchoo!`],
    [
        `I'm not going to pet that nasty creature! I might get fleas... or worse!`,
        `You're fairly nasty yourself, human. When was the last time you took a shower?`,
    ],
];

const pet: npcInteractionActionHandler = ({ player, npc }) => {
    const [remark, retort] = REMARKS[randomBetween(0, REMARKS.length - 1)];
    void dialogue(
        [player, { npc, key: 'camel' }],
        [player => [Mood.neutral, remark], ...(player.equipment.has(gameId(CAMULET)) ? [camel => [Mood.neutral, retort]] : [])],
    );
};

const plugin: ContentPlugin = {
    pluginId: 'rs:ali_the_camel',
    hooks: [{ type: 'npc_interaction', npcs: 'rs:ali_the_camel', options: 'pet', walkTo: true, handler: pet }],
};

export default plugin;
