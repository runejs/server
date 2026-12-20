import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { Mood } from '@plugins/quests/mesanim';
import { barcrawlOption, pubTalk } from './pub';

/**
 * Zambo at the Karamja Spirits Bar in Musa Point: 2004scape's area_karamja/zambo.rs2. "Yes please." is his Trade
 * (`p_opnpc(3)`), whichever plugin answers that.
 */
export const talkToZambo: npcInteractionActionHandler = ({ player, npc }) =>
    pubTalk(player, npc, then => [
        barkeeper => [Mood.quiz, 'Hey, are you wanting to try some of my fine wines and spirits? All brewed locally on Karamja island.'],
        options => [
            'Yes please.',
            [then(() => player.actionPipeline.call('npc_interaction', player, npc, npc.position, 'trade'))],
            'No, thank you.',
            [player => [Mood.neutral, 'No, thank you.']],
            ...barcrawlOption(player, npc, 'karamjaSpirits', "I'm doing Alfred Grimhand's barcrawl.", then),
        ],
    ]);
