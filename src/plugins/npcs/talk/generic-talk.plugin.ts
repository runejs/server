import type { NpcInteractionAction, NpcInteractionActionHook } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { CITIZENS, EAST_ARDOUGNE_CITIZENS, LOST_ON_KARAMJA, citizenTalk, eastArdougneTalk, lostOnKaramja } from './citizens';
import { BARBARIANS, GNOMES, GNOME_WOMEN, MONKS, barbarianTalk, gnomeTalk, gnomeWomanTalk, monkTalk } from './common-kinds';

/**
 * What the common people of 2006 say when spoken to: the towns' men and women, monks, barbarians, gnomes and gnome troops. Each is
 * heard last, after anything a quest (classic or dynamic) has to say through the same NPC, as classic-talk orders
 * them; an NPC with lines of its own elsewhere keeps them.
 */

const pick = <T>(choices: T[]): T => choices[randomBetween(0, choices.length - 1)];

const talk =
    (opening: DialogueTree, conversation: (action: NpcInteractionAction) => DialogueTree) => async (action: NpcInteractionAction) => {
        const { player, npc } = action;
        await dialogue([player, { npc, key: 'npc' }], [...opening, ...conversation(action)]);
    };

const hello = (line: string, mood: (typeof Mood)[keyof typeof Mood] = Mood.happy): DialogueTree => [player => [mood, line]];

const lastWord = (npcs: string[], handler: (action: NpcInteractionAction) => Promise<void>): NpcInteractionActionHook => ({
    type: 'npc_interaction',
    npcs,
    options: 'talk-to',
    walkTo: true,
    priority: -20,
    mayPass: true,
    handler,
});

export default {
    pluginId: 'rs:generic_talk',
    hooks: [
        lastWord(
            CITIZENS,
            talk(hello(`Hello, how's it going?`), ({ player, npc }) => pick(citizenTalk(player, npc))),
        ),
        lastWord(
            EAST_ARDOUGNE_CITIZENS,
            talk(hello(`Hello, how's it going?`), ({ player, npc }) => pick(eastArdougneTalk(player, npc))),
        ),
        lastWord(
            [LOST_ON_KARAMJA],
            talk([], () => pick(lostOnKaramja)),
        ),
        lastWord(
            MONKS,
            talk([], ({ player, npc }) => monkTalk(player, npc)),
        ),
        lastWord(
            BARBARIANS,
            talk([], ({ player, npc }) => pick(barbarianTalk(player, npc))),
        ),
        lastWord(
            GNOMES,
            talk(hello('Hello.', Mood.neutral), () => pick(gnomeTalk())),
        ),
        lastWord(
            GNOME_WOMEN,
            talk(hello('Hello.', Mood.neutral), ({ player }) => pick(gnomeWomanTalk(player))),
        ),
    ],
} as ContentPlugin;
