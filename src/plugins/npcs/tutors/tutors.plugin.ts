import { PASS } from '@engine/action/hook/action-hook';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { ACROSS_THE_BOOTH } from '@plugins/objects/bank/bank.plugin';
import { serverConfig } from '@server/game/game-server';
import { bankerTutor } from './banker-tutor';
import { cookingTutor } from './cooking-tutor';
import { craftingTutor } from './crafting-tutor';
import { fishingTutor } from './fishing-tutor';
import { glassblower } from './glassblower';
import { claimFromMagicTutor, magicTutor } from './magic-tutor';
import { meleeTutor } from './melee-tutor';
import { miningTutor } from './mining-tutor';
import { prayerTutor } from './prayer-tutor';
import { claimFromRangedTutor, rangedTutor } from './ranged-tutor';
import { smithingApprentice } from './smithing-apprentice';
import { type Talk, conversation } from './talk';
import { woodsmanTutor } from './woodsman-tutor';

/** The skill tutors of 27 September 2006 and Fritz the Glassblower: who says what is in each one's own file. */

const talkTo = (npc: string, script: (talk: Talk) => Promise<void>) =>
    ({
        type: 'npc_interaction',
        npcs: npc,
        options: 'talk-to',
        walkTo: true,
        priority: -20,
        mayPass: true,
        handler: conversation(script),
    }) as const;
const claimFrom = (npc: string, script: (talk: Talk) => Promise<void>) =>
    ({ type: 'npc_interaction', npcs: npc, options: 'claim', walkTo: true, handler: conversation(script) }) as const;

const harlan = conversation(meleeTutor);

export default {
    pluginId: 'rs:skill_tutors',
    hooks: [
        {
            // On our own tutorial he is a step of it, and passes to it: tutorial.plugin's hook stands right behind this one
            ...talkTo('rs:melee_combat_tutor', meleeTutor),
            handler: (details: NpcInteractionAction) =>
                serverConfig.tutorialEnabled && !details.player.savedMetadata.tutorialComplete ? PASS : harlan(details),
        },
        talkTo('rs:ranged_combat_tutor', rangedTutor),
        claimFrom('rs:ranged_combat_tutor', claimFromRangedTutor),
        talkTo('rs:magic_combat_tutor', magicTutor),
        claimFrom('rs:magic_combat_tutor', claimFromMagicTutor),
        talkTo('rs:cooking_tutor', cookingTutor),
        talkTo('rs:crafting_tutor', craftingTutor),
        talkTo('rs:fishing_tutor', fishingTutor),
        talkTo('rs:mining_tutor', miningTutor),
        talkTo('rs:prayer_tutor', prayerTutor),
        talkTo('rs:smithing_apprentice', smithingApprentice),
        talkTo('rs:woodsman_tutor', woodsmanTutor),
        // Behind the counter, as the bankers are
        { ...talkTo('rs:banker_tutor', bankerTutor), approachRange: ACROSS_THE_BOOTH },
        talkTo('rs:fritz_the_glassblower', glassblower),
    ],
} satisfies ContentPlugin;
