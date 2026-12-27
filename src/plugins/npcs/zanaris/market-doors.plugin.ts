import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { onDoorAxis, walkThroughDoubleDoor } from '@plugins/objects/doors/walk-through-door';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The magic doors of Zanaris' market, and the Gate Keepers who take a diamond from whoever goes in; out is free. They came with
 * Fairytale I, 27 February 2006, in the place of Lost City 377's door man. An OSRS recording has the tax paid (capture 86, ticks 10340
 * to 10346): the message, the step through and the door's sound in one tick. The other answers are the OSRS wiki's and 2009scape's,
 * which agree to the word with each other, and with the recording where it goes.
 *
 * What he says of his father, the tax asked and the four choices are in recording 424 (t12849 to 12979), words and faces. UNVERIFIED (CQ-88):
 * what follows the three choices beside "Okay...", and "Okay..." without a diamond. A film or a recording of them would settle it.
 */
const GATE_KEEPER = 'rs:gate_keeper';
const LEAVES = { left: 12045, right: 12047, leftOpen: 12046, rightOpen: 12048 };
const DIAMOND = 'rs:diamond';

const noTax: DialogueTree = [player => [Mood.sad, `I haven't brought my diamonds with me.`], keeper => [Mood.neutral, `No tax, no entry.`]];

const tax = (player: Player, pay: () => void): DialogueTree => [
    keeper => [Mood.neutral, `You may not pass through this door without paying the trading tax.`],
    player => [Mood.quiz, `So how much is the tax?`],
    keeper => [Mood.neutral, `The cost is one diamond.`],
    options => [
        `Okay...`,
        [
            player => [Mood.neutral, `Okay...`],
            ...(player.inventory.has(DIAMOND) ? [execute(pay)] : [player => [Mood.sad, `...but...`], ...noTax]),
        ],
        `A diamond? Are you crazy?`,
        [player => [Mood.confused, `A diamond? Are you crazy?`], keeper => [Mood.neutral, `Not at all. Those are the rules.`]],
        `I haven't brought my diamonds with me.`,
        noTax,
        `What do you do with all the diamonds you get?`,
        [
            player => [Mood.quiz, `What do you do with all the diamonds you get?`],
            keeper => [
                Mood.neutral,
                `Ever heard of fairylights? Well how do you think we make 'em? First we collect a pile of gems and then we get a spider to spin 'em into a long web, we light the jewels by imbuing each one with a little bit of magic.`,
            ],
            player => [Mood.quiz, `So you're telling me fairylights are made out of gems?`],
            keeper => [Mood.neutral, `That's right, how else could we make 'em twinkle so beautifully?`],
        ],
    ],
];

const openMarketDoor = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const goingIn = onDoorAxis(player, object);
    if (goingIn) {
        let paid = false;
        await dialogue(
            [player, { npc: GATE_KEEPER, key: 'keeper' }],
            tax(player, () => {
                paid = player.removeFirstItem(DIAMOND) !== -1;
            }),
        );
        if (!paid) {
            return;
        }
        player.sendMessage('You give the doorman a diamond.');
    }
    await walkThroughDoubleDoor(player, object, LEAVES, goingIn);
};

const talkToGateKeeper = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    await dialogue(
        [player, { npc: npc as Npc, key: 'keeper' }],
        [
            player => [Mood.quiz, `What happened to the old man who used to be the doorman?`],
            keeper => [Mood.neutral, `You mean my father? He went into retirement, I've taken over the family business instead.`],
            player => [Mood.shock, `Your father! But you don't look anything like him!`],
            keeper => [Mood.happy, `No, fortunately for me I inherited my good looks from my mother.`],
        ],
    );
};

export default {
    pluginId: 'rs:zanaris_market_doors',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: [`rs:object/${LEAVES.left}`, `rs:object/${LEAVES.right}`],
            options: 'open',
            walkTo: true,
            handler: openMarketDoor,
        },
        {
            type: 'npc_interaction',
            npcs: GATE_KEEPER,
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talkToGateKeeper,
        },
    ],
} satisfies ContentPlugin;
