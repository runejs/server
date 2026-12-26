import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { KITTENS, ownsCat } from '@plugins/npcs/cats/kinds';
import { beginsAnew, comesOut, lifeOf } from '@plugins/npcs/cats/life';
import { MEDAL_RATS } from '@plugins/npcs/cats/vermin';
import { followerOf, hasFollower } from '@plugins/npcs/followers/followers';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';
import { QUEST_ID, Stage, isDone, owns, reach, stageOf } from './stages';

/**
 * Gertrude, west of Varrock: gertrude.rs2, whose faces these are.
 *
 * UNVERIFIED (GC-31): what she says once the quest is done and there is no cat to speak of, which Lost City has from RuneScape Classic. A film
 * of 2005 to 2007 of her, before Rat Catchers, would settle it.
 */
const PRICE = 100;
const MEDAL = 'rs:cat_training_medal';

/** A kitten of one of six colours, at their heels at once; into the pack where an overgrown cat walks there already. */
const givesKitten = async (player: Player): Promise<void> => {
    const kitten = KITTENS[randomBetween(0, KITTENS.length - 1)];
    beginsAnew(player);
    if (hasFollower(player)) {
        giveOrDrop(player, { itemId: gameId(kitten.item), amount: 1 });
        return;
    }
    // Recorded so, a tick apart (OSRS 3219, t25203)
    await comesOut(player, kitten.npc, 'Meeooow!');
    await activeWorld.ticks(1);
    followerOf(player)?.say('Miaow!');
};

const begins = (player: Player): DialogueTree => [
    player => [Mood.neutral, 'Well, I suppose I could.'],
    execute(() => reach(player, Stage.started)),
    gertrude => [Mood.happy, 'Really? Thank you so much! I really have no idea where she could be!'],
    gertrude => [Mood.neutral, "I think my sons, Shilop and Wilough, saw the cat last. They'll be out in the market place."],
    player => [Mood.happy, "Alright then, I'll see what I can do."],
];

const asks = (): DialogueTree => [
    options => [
        'Well, I suppose I could.',
        [leadTo(begins)],
        "What's in it for me?",
        [
            player => [Mood.confused, "What's in it for me?"],
            gertrude => [Mood.sad, "I'm sorry, I'm too poor to pay you anything. The best I could offer is a warm meal. So, can you help?"],
            leadTo(asks),
        ],
        "Sorry, I'm too busy to play pet rescue.",
        [
            player => [Mood.bored, "Sorry, I'm too busy to play pet rescue."],
            gertrude => [Mood.sad, "Well, okay then. I'll have to find someone else."],
        ],
    ],
];

const TALKS: Record<number, DialogueTree> = {
    [Stage.notStarted]: [
        player => [Mood.happy, 'Hello, are you okay?'],
        gertrude => [Mood.angry, 'Do I look ok? Those kids drive me crazy.'],
        gertrude => [Mood.sad, "I'm sorry. It's just that I've lost her."],
        player => [Mood.confused, 'Lost who?'],
        gertrude => [Mood.sad, 'Fluffs, poor Fluffs. She never hurt anyone.'],
        player => [Mood.confused, "Who's Fluffs?"],
        gertrude => [
            Mood.sad,
            "My beloved feline friend Fluffs. She's been purring by my side for almost a decade. Please, could you go search for her while I look over the kids?",
        ],
        leadTo(asks),
    ],
    [Stage.started]: [
        player => [Mood.happy, 'Hello Gertrude.'],
        gertrude => [Mood.confused, 'Have you seen my poor Fluffs?'],
        player => [Mood.sad, "I'm afraid not."],
        gertrude => [Mood.neutral, 'What about Shilop?'],
        player => [Mood.confused, 'No sign of him either.'],
        gertrude => [Mood.confused, 'Hmmm...strange, he should be at the market.'],
    ],
    [Stage.paidBoy]: [
        player => [Mood.happy, 'Hello Gertrude.'],
        gertrude => [Mood.neutral, "Hello again, did you manage to find Shilop? I can't keep an eye on him for the life of me."],
        player => [Mood.happy, 'He does seem quite a handful.'],
        gertrude => [Mood.neutral, 'You have no idea! Did he help at all?'],
        player => [Mood.neutral, "I think so, I'm just going to look now."],
        gertrude => [Mood.happy, 'Thanks again, adventurer.'],
    ],
    [Stage.gaveMilk]: [
        player => [Mood.happy, 'Hello again.'],
        gertrude => [Mood.neutral, "Hello. How's it going? Any luck?"],
        player => [Mood.happy, "Yes, I've found Fluffs!"],
        gertrude => [Mood.happy, 'Well well, you are clever! Did you bring her back?'],
        player => [Mood.confused, "Well, that's the thing, she refuses to leave."],
        gertrude => [Mood.sad, "Oh dear, oh dear! Maybe she's just hungry. She loves doogle sardines but I'm all out."],
        player => [Mood.confused, 'Doogle sardines?'],
        gertrude => [
            Mood.neutral,
            "Yes, raw sardines seasoned with doogle leaves. Unfortunately I've used all my doogle leaves, but you may find some in the woods out back.",
        ],
    ],
    [Stage.gaveSardine]: [
        player => [Mood.happy, 'Hi!'],
        gertrude => [Mood.neutral, 'Hey traveller, did Fluffs eat the sardines?'],
        player => [Mood.happy, "Yeah, she loved them, but she still won't leave."],
        gertrude => [Mood.confused, 'Well that is strange, there must be a reason.'],
    ],
    [Stage.rescued]: [
        player => [Mood.neutral, 'Hello Gertrude. Fluffs ran off with her kitten.'],
        gertrude => [
            Mood.happy,
            "You're back! Thank you! Thank you! Fluffs just came back! I think she was just upset as she couldn't find her kitten.",
        ],
        text => 'Gertrude gives you a hug.',
        gertrude => [Mood.happy, "If you hadn't found her kitten it would have died out there!"],
        player => [Mood.happy, "That's okay, I like to do my bit."],
        gertrude => [
            Mood.happy,
            "I don't know how to thank you. I have no real material possessions. I do have kittens! I can only really look after one.",
        ],
        player => [Mood.neutral, 'Well, if it needs a home.'],
        gertrude => [Mood.happy, "I would sell it to my cousin in West Ardougne. I hear there's a rat epidemic there. But it's too far."],
        gertrude => [Mood.happy, 'Here you go, look after her and thank you again!'],
        text => 'Gertrude gives you a kitten.',
    ],
};

/** Who is being rewarded: another click meanwhile is not another reward. */
const rewarded = new WeakSet<Player>();
const APART = 4;
const FOOD = ['rs:chocolate_cake:0', 'rs:stew'];

/** The kitten, the food, and the quest is done. Whoever leaves in the middle gets the rest from her another time, and nothing twice. */
const rewards = async (player: Player): Promise<void> => {
    if (rewarded.has(player)) {
        return;
    }
    rewarded.add(player);
    try {
        const { metadata } = player.getQuest(QUEST_ID);
        if (!metadata.hasKitten) {
            metadata.hasKitten = true;
            await givesKitten(player);
        }
        await activeWorld.ticks(APART);
        if (!player.hasLeft && !metadata.hasFood) {
            metadata.hasFood = true;
            player.sendMessage('... and some food!');
            FOOD.forEach(item => giveOrDrop(player, { itemId: gameId(item), amount: 1 }));
        }
        await activeWorld.ticks(APART);
        if (!player.hasLeft) {
            player.setQuestProgress(QUEST_ID, 'complete');
        }
    } finally {
        rewarded.delete(player);
    }
};

const another = async (
    player: Player,
    gertrude: { npc: Parameters<npcInteractionActionHandler>[0]['npc']; key: string },
): Promise<void> => {
    let wantsOne = false;
    const hasMoney = coinsHeld(player) >= PRICE;
    await dialogue(
        [player, gertrude],
        [
            player => [Mood.happy, 'Do you have any more kittens?'],
            gertrude => [Mood.happy, 'Indeed I have. They are 100 coins each, do you want one?'],
            ...(hasMoney
                ? ([
                      options => [
                          'Yes please.',
                          [
                              player => [Mood.happy, 'Yes please.'],
                              gertrude => [Mood.happy, 'Okay then, here you go.'],
                              player => [Mood.happy, 'Thanks.'],
                              execute(() => (wantsOne = true)),
                          ],
                          'No thanks.',
                          [player => [Mood.neutral, "No thanks, I've paid that boy enough already."]],
                      ],
                  ] as DialogueTree)
                : ([player => [Mood.neutral, "Oops, looks like I'm a bit short. I'll have to come back later."]] as DialogueTree)),
        ],
    );
    if (wantsOne && coinsHeld(player) >= PRICE) {
        payCoins(player, PRICE);
        await givesKitten(player);
        await dialogue([player], [text => 'Gertrude gives you another kitten.']);
    }
};

const SMALL_TALK: DialogueTree = [
    player => [Mood.neutral, 'Hello again Gertrude.'],
    gertrude => [Mood.neutral, 'Well hello adventurer, how are you?'],
    player => [Mood.neutral, 'Pretty good, thanks. Yourself?'],
    gertrude => [Mood.neutral, 'Same old, running after Shilop most of the time.'],
    player => [Mood.neutral, "Nevermind, I'm sure he'll calm down with age."],
];

const medal = (player: Player): DialogueTree => [
    player => [Mood.happy, 'Hello again Gertrude!'],
    gertrude => [Mood.neutral, 'Well, hello adventurer! How are you?'],
    player => [Mood.happy, 'My cat has caught 100 rats!'],
    gertrude => [Mood.neutral, 'Well well! You are good with cats!'],
    ...(player.inventory.hasSpace()
        ? ([
              gertrude => [Mood.neutral, 'Here, I have a little present for you...'],
              execute(() => player.giveItem(MEDAL)),
              item => [MEDAL, 'Gertrude gives you a small medal.'],
              player => [Mood.neutral, 'Hey thanks Gertrude.'],
          ] as DialogueTree)
        : ([gertrude => [Mood.neutral, 'Free up a little space so I can give you a present.']] as DialogueTree)),
];

export const talkToGertrude: npcInteractionActionHandler = async ({ player, npc }) => {
    const gertrude = { npc, key: 'gertrude' };
    if (!isDone(player)) {
        const stage = stageOf(player);
        const isHeard = await dialogue([player, gertrude], TALKS[stage]);
        if (isHeard && stage === Stage.rescued && stageOf(player) === Stage.rescued) {
            await rewards(player);
        }
    } else if (lifeOf(player).rats >= MEDAL_RATS && ownsCat(player, 'cat', 'kitten') && !owns(player, MEDAL)) {
        await dialogue([player, gertrude], medal(player));
    } else if (ownsCat(player, 'kitten', 'cat')) {
        await dialogue([player, gertrude], SMALL_TALK);
    } else {
        await another(player, gertrude);
    }
};
