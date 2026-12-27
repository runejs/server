import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';

/**
 * People with a few words each: Falador's gardeners, Usi of Nardah, Rolad the dwarf and Bellemorde the cat. The words are
 * the OSRS wiki's transcripts (Gardener rev 14328678, Usi 15033575, Rolad 14460881, Bellemorde 15397505), as they are to a
 * player who has done none of their quests: Spirits of the Elid, which has its own for Usi, Between a Rock and Rat Catchers, which are not built.
 *
 * UNVERIFIED (MT-20): no source gives their faces, so they are neutral. A recording would settle them.
 */
const face = Mood.neutral;
const CATSPEAK_AMULETS = ['rs:catspeak_amulet', 'rs:catspeak_amulet_e'];

const gardener: DialogueTree = [
    player => [face, `Hello.`],
    npc => [
        face,
        `Oi'm busy. If tha' wants owt, tha' can go find Wyson. He's ta boss 'round here. And KEEP YER TRAMPIN' FEET ORFF MA' FLOWERS!`,
    ],
    player => [face, `Right...`],
];

const TALKS: Record<string, (player: Player) => DialogueTree> = {
    'rs:gardener': () => gardener,
    'rs:gardener:3234': () => gardener,
    'rs:usi': () => [player => [face, `Good day to you.`], npc => [face, `It's not that good, it's a bit warm.`]],
    'rs:rolad': ({ username }) => [
        npc => [face, `Oh, hello... do I know you?`],
        player => [face, `Ehm... well... my name is ${username}, if that rings any bell?`],
        npc => [face, `No, never heard of you.`],
    ],
    'rs:bellemorde': player =>
        CATSPEAK_AMULETS.some(amulet => player.isItemEquipped(amulet))
            ? [
                  player => [face, `Hello Bellemorde.`],
                  npc => [face, `Hello human.`],
                  player => [face, `Would you like a fish?`],
                  npc => [face, `I don't want your fish. I hunt and eat what I need by myself.`],
              ]
            : [player => [face, `Hello puss.`], npc => [face, `Hiss!`]],
};

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, { npc, key: 'npc' }], TALKS[npc.key](player));
};

export default {
    pluginId: 'rs:passers_by',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: Object.keys(TALKS),
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
    ],
};
