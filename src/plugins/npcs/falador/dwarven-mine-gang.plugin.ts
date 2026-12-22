import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';

/**
 * 'Cuffs', Narf, Rusty and Jeff, who are certainly not robbers, on the path by the Dwarven Mine since 20 Feb 2006. The
 * words are the OSRS wiki's transcripts (revs 14275855, 14407206, 15127288, 14252544).
 *
 * UNVERIFIED (MT-20): no source gives their faces, so they are neutral. A recording would settle them.
 */
const face = Mood.neutral;

const TALKS: Record<string, (player: Player) => DialogueTree> = {
    'rs:cuffs': () => [
        player => [face, `Hello. Nice day for a walk, isn't it?`],
        robber => [face, `A walk? Oh yes, that's what we're doing. We're just out here for a walk.`],
        player => [
            face,
            `I'm glad you're just out here for a walk. A more suspicious person would think you were waiting here to attack weak-looking travellers.`,
        ],
        robber => [face, `Nope, we'd never do anything like that. Just a band of innocent walkers, that's us.`],
        player => [face, `Alright, have a nice walk.`],
    ],
    'rs:narf': ({ username }) => [
        player => [face, `That's a funny name you've got.`],
        robber => [face, `'Narf'? You think that's funny? At least I don't call myself ${username}! Where did you get a name like that?`],
        player => [face, `It seemed like a good idea at the time!`],
        robber => [face, `Bah!`],
    ],
    'rs:rusty': () => [
        robber => [face, `Hiya. Are you carrying anything valuable?`],
        player => [face, `Why are you asking?`],
        robber => [face, `Um... It's a quiz. I'm asking everyone I meet if they're carrying anything valuable.`],
        player => [face, `What would you do if I said I had loads of expensive items with me?`],
        robber => [face, `Ooh, do you? It's been ages since anyone said they'd got anything worth stealing.`],
        player => [face, `'Anything worth stealing'?`],
        robber => [face, `Um... Not that I'd dream of stealing anything!`],
        player => [face, `Well, I'll say I'm not carrying anything valuable at all.`],
        robber => [face, `Oh, what a shame.`],
    ],
    'rs:jeff': () => [
        robber => [face, `Tell me, is the guard still watching us?`],
        player => [face, `Why would you care if there's a guard watching you?`],
        robber => [face, `Oh, forget it.`],
    ],
};

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, { npc, key: 'robber' }], TALKS[npc.key](player));
};

export default {
    pluginId: 'rs:dwarven_mine_gang',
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
