import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { GENERALS, Stage, grubfootFor, stageOf } from './stages';

/**
 * Grubfoot, who tries the armour on: 2009scape's GrubfootDialogue, its "kinda of sad" the OSRS "kind of sad". He
 * speaks with the head of the colour he wears, and General Bentnoze (4493, as in 2009scape) tells him to shut up.
 */
const lines = (stage: number | 'complete'): DialogueTree => {
    if (stage === 'complete') {
        return [
            grubfoot => [Mood.goblin, `Me lonely.`],
            player => [Mood.neutral, `Why?`],
            grubfoot => [
                Mood.goblin,
                `Other goblins in village follow either General Wartface or General Bentnoze. Me try to follow both but then me get left out of both groups.`,
            ],
        ];
    }
    if (stage === Stage.wantsBlue) {
        return [
            grubfoot => [Mood.goblin, `Me not like this orange armour. Make me look like that thing.`],
            player => [Mood.neutral, `Look like what thing?`],
            grubfoot => [Mood.goblin, `That fruit thing. The one that orange. What it called?`],
            player => [Mood.neutral, `An orange?`],
            grubfoot => [Mood.goblin, `That right. This armour make me look same colour as orange-fruit.`],
        ];
    }
    if (stage === Stage.wantsBrown) {
        return [
            grubfoot => [Mood.goblin, `Me not like this blue colour.`],
            player => [Mood.neutral, `Why not?`],
            grubfoot => [Mood.goblin, `Me not know. It just make me feel...`],
            player => [Mood.neutral, `Makes you feel blue?`],
            grubfoot => [Mood.goblin, `Makes me feel kind of sad.`],
        ];
    }
    return [
        grubfoot => [Mood.goblin, `Grubfoot wear red armour! Grubfoot wear green armour!`],
        grubfoot => [Mood.goblin, `Why they not make up their minds?`],
    ];
};

export const talkToGrubfoot: npcInteractionActionHandler = async ({ player }) => {
    const stage = stageOf(player);
    await dialogue(
        [player, { npc: grubfootFor(stage), key: 'grubfoot' }, { npc: GENERALS.rework.bentnoze, key: 'bentnoze' }],
        [...lines(stage), bentnoze => [Mood.goblin, `Shut up Grubfoot!`]],
    );
};
