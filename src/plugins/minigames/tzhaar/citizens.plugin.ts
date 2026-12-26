import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { shopkeeperTalk } from '@plugins/npcs/shops/shopkeeper-talk-to';
import { openPinSettings } from '@plugins/objects/bank/bank-pin-screens';
import { ACROSS_THE_BOOTH, openBankInterface } from '@plugins/objects/bank/bank.plugin';
import { Mood } from '@plugins/quests/mesanim';
import { casteName } from './caste';
import { HUR_EXPLAINS, MEJ_EXPLAINS, castesExplained, ketExplains } from './caste-talk';

/**
 * The TzHaar with a trade, talked to: the three shopkeepers, the banker, and the guards. The OSRS wiki's transcripts, without what came
 * later: the banker's collecting of items and selling of space, and all about the inner city, which opened in 2017.
 *
 * UNVERIFIED (TZ-7): the faces, which the transcripts do not give. A recording of the talks would settle them.
 *
 * UNVERIFIED (CW-120): what a guard said in 2006 of the way they bar. OSRS's guard has "Why can't I go past here?" and "What are you
 * guarding?", whose answers speak of the inner city, so neither is asked here. A film of 2005 to 2007 of the talk would settle it.
 */
const BANKER = 'rs:tzhaar_ket_zuh';
const GUARDS = ['rs:tzhaar_ket:2624', 'rs:tzhaar_ket:2625'];

const FINE: DialogueTree = [player => [Mood.neutral, "No I'm fine thanks."]];

const trades =
    (whatIAm: DialogueTree) =>
    (shop: DialogueTree, player: Player): DialogueTree => [
        keeper => [Mood.quiz, `Can I help you ${casteName(player)}?`],
        options => [
            'What do you have to trade?',
            shop,
            'What did you call me?',
            castesExplained(player, whatIAm),
            "No I'm fine thanks.",
            FINE,
        ],
    ];

const banks: npcInteractionActionHandler = async ({ player, npc }) => {
    let opens: 'bank' | 'pin' | undefined;
    await dialogue(
        [player, { npc, key: 'keeper' }],
        [
            keeper => [Mood.quiz, `Can I help you ${casteName(player)}?`],
            options => [
                "I'd like to access my bank account please.",
                [execute(() => (opens = 'bank'))],
                "I'd like to check my PIN settings.",
                [player => [Mood.neutral, "I'd like to check my PIN settings."], execute(() => (opens = 'pin'))],
                'What did you call me?',
                castesExplained(player, ketExplains('Daft')),
                "No I'm fine thanks.",
                FINE,
            ],
        ],
    );
    if (opens === 'bank') {
        openBankInterface({ player } as Parameters<typeof openBankInterface>[0]);
    } else if (opens === 'pin') {
        openPinSettings(player);
    }
};

const guards: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'keeper' }],
        [
            keeper => [Mood.quiz, `You need help ${casteName(player)}?`],
            options => ['What did you call me?', castesExplained(player, ketExplains('Silly')), "No I'm fine thanks.", FINE],
        ],
    );
};

export default {
    pluginId: 'rs:tzhaar_citizens',
    hooks: [
        shopkeeperTalk('rs:tzhaar_hur_tel', trades(HUR_EXPLAINS)),
        shopkeeperTalk('rs:tzhaar_hur_lek', trades(HUR_EXPLAINS)),
        shopkeeperTalk('rs:tzhaar_mej_roh', trades(MEJ_EXPLAINS)),
        {
            type: 'npc_interaction',
            npcs: BANKER,
            options: 'talk-to',
            walkTo: true,
            approachRange: ACROSS_THE_BOOTH,
            priority: -20,
            mayPass: true,
            handler: banks,
        },
        { type: 'npc_interaction', npcs: GUARDS, options: 'talk-to', walkTo: true, priority: -20, mayPass: true, handler: guards },
    ],
} satisfies ContentPlugin;
