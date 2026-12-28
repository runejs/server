import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Litara, by the hole down to the Stronghold of Security, whose brother went in. Jagex's guide of October 2006 has her ask "only that
 * someone bring her news of her lost brother"; the words are the OSRS wiki's Transcript:Litara, without what came with later quests.
 *
 * UNVERIFIED (SOS-2): the words, as no page or film of 2006 has them (both games have 9 of its 11 sentences, so of August 2007 or before), and every face but
 * her first, which is recorded (OSRS). A film of
 * the talk would settle them.
 */
const face = Mood.neutral;

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'litara' }],
        [
            litara => [Mood.happy, `Hello there. You look lost, are you okay?`],
            options => [
                `I'm looking for a stronghold or something...`,
                [
                    player => [face, `I'm looking for a stronghold or something...`],
                    litara => [face, `Ahh... the Stronghold of Security. It's down there.`],
                    text => `Litara points at the hole in the ground that looks like you could squeeze through.`,
                    player => [face, `Looks kind of... deep and dark.`],
                    litara => [face, `Yeah... tell that to my brother, he still hasn't come back.`],
                    player => [face, `Your brother?`],
                    litara => [
                        face,
                        `He's an explorer too. When the miner fell down that hole he'd made and came back babbling about doors, questions and treasure, my brother went to explore. No-one has seen him since.`,
                    ],
                    player => [face, `Oh... that's not good.`],
                    litara => [
                        face,
                        `Lots of people have been down there, but none of them have seen him. Let me know if you do, will you?`,
                    ],
                    player => [face, `I'll certainly keep my eyes open.`],
                ],
                `I'm fine, just passing through.`,
                [player => [face, `I'm fine, just passing through.`]],
            ],
        ],
    );
};

const plugin: ContentPlugin = {
    pluginId: 'rs:litara',
    hooks: [{ type: 'npc_interaction', npcs: 'rs:litara', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk }],
};

export default plugin;
