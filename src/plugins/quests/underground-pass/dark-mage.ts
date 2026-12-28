import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import { takeOne } from '@plugins/items/take-one';
import { evenIfTheyLeave } from '@plugins/player/even-if-they-leave';
import { Mood } from '@plugins/quests/mesanim';
import { waitsBeside } from '@plugins/quests/waits-there';
import { coinsHeld, payCoins } from '@plugins/travel/fare';
import { Item, carries, gives, isDone } from './stages';

/** The dark mage in West Ardougne, who mends Iban's staff for whoever has done the quest: darkmage.rs2. "200.000 gp" is tip.it's too (28 September 2006). */
const PRICE = 200_000;

const INTERRUPTED: DialogueTree = [player => [Mood.happy, `Hello there.`], mage => [Mood.angry, `Why do you interrupt me, traveller?`]];
const ONLY_LOOKING: DialogueTree = [
    ...INTERRUPTED,
    player => [Mood.neutral, `I'm just looking around.`],
    mage => [Mood.sad, `There's nothing to see here,\njust despair and death.`],
];
const AGREED = `Okay then.`;
const NO_CHANCE = `No chance. that's ridiculous!`;
const mends = (isShort: boolean, agrees: () => void): DialogueTree => [
    player => [Mood.neutral, `Could you fix this staff?`],
    mage => [Mood.shock, `Almighty Zamorak! The Staff of Iban!`],
    player => [Mood.neutral, `Can you fix it?`],
    mage => [Mood.shock, `This truly is dangerous magic, traveller.\nI can fix it, but it will cost you.\nThe process could kill me.`],
    player => [Mood.neutral, `How much?`],
    mage => [Mood.neutral, `200,000 gold pieces. Not a penny less.`],
    options => [
        AGREED,
        isShort ? [player => [Mood.sad, `Oops! I'm a bit short.`]] : [execute(agrees)],
        NO_CHANCE,
        [mage => [Mood.bored, `...Fine by me.`]],
    ],
];

export const talkToDarkMage: npcInteractionActionHandler = async ({ player, npc }) => {
    const speakers = [player, { npc, key: 'mage' }];
    if (!isDone(player)) {
        await dialogue(speakers, ONLY_LOOKING);
        return;
    }
    let isAgreed = false;
    await dialogue(speakers, [
        ...INTERRUPTED,
        player => [Mood.neutral, `I just wondered what you're doing?`],
        mage => [Mood.neutral, `I experiment with dark magic. It's a dangerous craft.`],
        ...(carries(player, Item.brokenStaff)
            ? mends(coinsHeld(player) < PRICE, () => {
                  isAgreed = true;
              })
            : []),
    ]);
    if (!isAgreed || coinsHeld(player) < PRICE || !takeOne(player, Item.brokenStaff)) {
        return;
    }
    payCoins(player, PRICE);
    const returns = evenIfTheyLeave(player, () => gives(player, Item.staff));
    player.sendMessage('You give the mage 200,000 coins and the staff.');
    const stays = await waitsBeside(player, 2);
    returns();
    if (stays) {
        await dialogue(speakers, [
            item => [Item.staff, `The mage fixes the staff and returns it to you.`],
            player => [Mood.happy, `Thanks. I appreciate that.`],
            mage => [Mood.neutral, `You be careful with that thing!`],
        ]);
    }
};
