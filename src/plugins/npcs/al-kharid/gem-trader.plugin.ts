import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { asksForAvan } from '@plugins/quests/family-crest/asked-of-avan';
import { Stage, setStage } from '@plugins/quests/family-crest/stages';
import { Mood } from '@plugins/quests/mesanim';

/** The gem trader of Al Kharid, who is the one there to have seen Avan (Family Crest): Lost City 377's gem_trader.rs2, line for line. */
const GEM_TRADER = 'rs:alkharid_gem_trader';

const trade: npcInteractionActionHandler = ({ player }) => findShop(GEM_TRADER)?.open(player);

const talk: npcInteractionActionHandler = async details => {
    const { player, npc } = details;
    let buys = false;
    await dialogue(
        [player, { npc, key: 'trader' }],
        [
            trader => [Mood.neutral, `Good day to you traveller.\nWould you be interested in buying some gems?`],
            options => [
                `Yes please.`,
                [player => [Mood.neutral, `Yes please.`], execute(() => (buys = true))],
                `No thank you.`,
                [player => [Mood.neutral, `No thank you.`], trader => [Mood.neutral, `Eh, suit yourself.`]],
                ...asksForAvan(
                    player,
                    [
                        trader => [
                            Mood.confused,
                            `Fitzharmon eh? Hmmm.... If I'm not mistaken that's the family name of a member of the Varrockian nobility. You know, I HAVE seen someone of that`,
                        ],
                        trader => [
                            Mood.neutral,
                            `persuasion around here recently... Wearing a poncey yellow cape he was! Came in here all la-di-dah, high and mighty, asking for jewelry made`,
                        ],
                        trader => [
                            Mood.neutral,
                            `from 'perfect gold' - whatever that is - like 'normal' golds just not good enough for little lord fancy pants there! I told him to head to the desert`,
                        ],
                        trader => [
                            Mood.neutral,
                            `'Cos I know theres gold out there, in them there sand dunes... and if it's not up to his lordships high standards of 'gold perfection'...`,
                        ],
                        trader => [Mood.neutral, `Maybe we'll all get lucky and the scorpions will deal with him.`],
                        execute(() => setStage(player, Stage.spokenToGemTrader)),
                    ],
                    Mood.quiz,
                ),
            ],
        ],
    );
    if (buys) {
        await trade(details);
    }
};

export default {
    pluginId: 'rs:gem_trader',
    hooks: [
        { type: 'npc_interaction', npcs: GEM_TRADER, options: 'trade', walkTo: true, handler: trade },
        { type: 'npc_interaction', npcs: GEM_TRADER, options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk },
    ],
} satisfies ContentPlugin;
