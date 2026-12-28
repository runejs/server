import type { itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import type { WorldItem } from '@engine/world/items/world-item';
import { Position } from '@engine/world/position';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { evenIfTheyLeave } from '@plugins/player/even-if-they-leave';
import { npcNear, npcNearTile } from '@plugins/quests/fight-arena/stages';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { BRUNDT } from './brundt';
import { fremennikName, isFremennik, isUnderWay, stateOf, takesOn, trialOf, update, wins } from './stages';
import { bothAs, orOfTheFlower } from './trades';

/** Manni the Reveller, the two who drink with him, and the match he always loses to a keg without alcohol: viking_reveller.rs2. */
export const MANNI = 'rs:manni_the_reveller';
export const DRINKERS = ['rs:bjorn', 'rs:eldgrim'];
const THORA = 'rs:thora_the_barkeep';

export const KEG = 'rs:keg_of_beer';
export const WEAK_KEG = 'rs:low_alcohol_keg';
/** The one keg that is Manni's, on the table by the bar. */
const HIS_KEG_AT = new Position(2660, 3676, 0);
const SEES_AS_FAR_AS = 10;
/** Whence whoever hears the bang is counted, wherever in the hall the player is. */
const MIDDLE_OF_THE_HALL = new Position(2659, 3674, 0);

const DRINKS_TANKARD = 1327;
const DRINKS_KEG = 1330;
const GULPS = 'rs:sound/liquid';
const BANG = 'rs:sound/explosion';
/** Where the pipe comes in, which all heads turn to. */
const DRAIN = new Position(2663, 3674, 0);
const BANG_AT = new Position(2659, 3685, 0);
/** camshake(3, 0, 20, 2). */
const REELS = [3, 0, 20, 2] as const;

const isInLonghall = ({ x, y, level }: Position): boolean => level === 0 && x >= 2655 && x <= 2662 && y >= 3665 && y <= 3681;

const ALL_SORTS: DialogueTree[] = [
    [
        manni => [Mood.happy, `I'm now a member of the counshil of eblars? Thanksh a lot buddy! (hic) Letsh have a drink to celebrate!`],
        player => [Mood.confused, `Uh... I'll take that as a no.`],
    ],
    [manni => [Mood.happy, `(hic) Washa counshil wha?`], player => [Mood.neutral, `I guess not.`]],
    [manni => [Mood.happy, `Wha? Wassha counshil? (hic) No counshil gone meshup my drink!`], player => [Mood.confused, `Er.... okay.`]],
    [
        manni => [
            Mood.happy,
            `Counshil alwaysh meshing up my drinksh 'do thish, do that, pass this tesht something something something something'.. man I hate that counshil.`,
        ],
        player => [Mood.neutral, `I guess you're not then.`],
    ],
];

export const talkToDrinker: npcInteractionActionHandler = async ({ player, npc }) => {
    const tree = isFremennik(player)
        ? [
              manni => [Mood.happy, `Hey! Itsh you again! Whatshyerfashe!`],
              player => [Mood.quiz, `${player.displayName}?`],
              manni => [Mood.happy, `Nah nah nah, not them, the other one, whatshyerfashe!`],
              player => [Mood.quiz, `${fremennikName(player)}?`],
              manni => [Mood.happy, `Thatsh what I said diddle I?`],
              player => [Mood.confused, `Um.... okay. I'll leave you to your drinking.`],
              manni => [Mood.happy, `Thanksh pal! You're alright!`],
          ]
        : isUnderWay(player)
          ? [
                player => [Mood.quiz, `I know this is a bit of a long shot... but are you a member of the council of elders?`],
                ...ALL_SORTS[randomBetween(0, ALL_SORTS.length - 1)],
            ]
          : [
                player => [Mood.neutral, `Hello there.`],
                manni => [Mood.happy, `Hey! scheck it out! Itsh an outerlandub! Yer shud go shpeak to the chieftain!`],
                player => [Mood.quiz, `The who?`],
                manni => [Mood.happy, `That guy over there by that stuff! (hic) Yeh, abshoultely! He's da bosh!`],
            ];
    await dialogue([player, { npc, key: 'manni' }], tree);
};

const challenges = (player: Player): DialogueTree => [
    player => [Mood.happy, `Hello there!`],
    manni => [
        Mood.neutral,
        `Hello outerlander. I overheard your conversation with Brundt just now. You wish to become a member of the Fremennik?`,
    ],
    player => [Mood.happy, `That's right! Why, are you on the council?`],
    manni => [
        Mood.neutral,
        `Do not let my drink-soused appearance fool you, I earnt my place on the council many years past. I am always glad to see new blood enter our tribe, and will happily vote for you.`,
    ],
    player => [Mood.happy, `Great!`],
    manni => [
        Mood.neutral,
        `...Providing you can pass a little test for me. As a Fremennik, you will need to show cunning, stamina, fortitude, and an iron constitution. I know of only one way to test all of these.`,
    ],
    player => [Mood.quiz, `And what's that?`],
    manni => [Mood.happy, `Why, a drinking contest!`],
    manni => [
        Mood.neutral,
        `The task is simple enough! You versus me, a stiff drink each, last man standing wins the trial. So what say you?`,
    ],
    options => [
        `Yes`,
        [
            execute(() => takesOn(player, 'manni')),
            player => [Mood.neutral, `A drinking contest? Easy. Set them up, and I'll knock them back.`],
            manni => [Mood.neutral, `When you are ready to begin, go and pick up a keg from that table over there, and come back here.`],
            manni => [
                Mood.neutral,
                `We start when you have your keg of beer with you, and finish when one of us can drink no more and yields.`,
            ],
        ],
        `No`,
        [
            player => [Mood.neutral, `I don't think drinking myself into a stupor is a very good way of testing my worthiness.`],
            manni => [
                Mood.neutral,
                `Well, perhaps it's not, but it's my way. If you want my vote at the council, I'm afraid you're going to have to drink me under the table.`,
            ],
            player => [Mood.neutral, `I'm going to find someone else to vote for me then.`],
            manni => [Mood.neutral, `As you wish, outerlander.`],
        ],
    ],
];

/** He drinks first; whoever has beer in their keg loses. A match broken off costs the keg only once it is drunk. */
const match = async (player: Player, manni: Npc): Promise<void> => {
    if (
        !(await dialogue(
            [player, { npc: manni, key: 'manni' }],
            [
                player => [Mood.happy, `Yes, let's start this drinking contest!`],
                manni => [Mood.neutral, `As you wish outerlander; I will drink first, then you will drink.`],
            ],
        ))
    ) {
        return;
    }
    manni.playAnimation(DRINKS_TANKARD);
    if (!(await waitsThere(player, 1))) {
        return;
    }
    player.sendMessage('The Fremennik drinks his tankard first. He staggers a little bit.');
    if (!(await waitsThere(player, 4)) || !player.inventory.has(KEG)) {
        return;
    }
    const isWeak = stateOf(player).hasWeakBeer === true;
    player.sendMessage(
        isWeak ? "You drink from your keg. You don't feel at all drunk." : 'You drink from your keg. You feel extremely drunk...',
    );
    player.playAnimation(DRINKS_KEG);
    if (!isWeak) {
        player.playSound(GULPS);
    }
    if (!(await waitsThere(player, 1))) {
        return;
    }
    player.removeFirstItem(KEG);
    await (isWeak ? drinksHimDown(player, manni) : isDrunkDown(player, manni));
};

const drinksHimDown = async (player: Player, manni: Npc): Promise<void> => {
    if (!(await waitsThere(player, 2))) {
        return;
    }
    // Won however much of it they hear out, or if they leave the world meanwhile
    const hasWon = evenIfTheyLeave(player, () => {
        wins(player, 'manni');
        update(player, { crackerInPipe: false, hasWeakBeer: false, knowsSalesman: false });
    });
    await dialogue(
        [player, { npc: manni, key: 'manni' }],
        [
            player => [Mood.happy, `Aaaah, lovely stuff. So you want to get the next round in, or shall I? You don't look so good there!`],
            manni => [
                Mood.shock,
                `Wassha? Guh? You drank that whole keg! But it dinna affect you at all! I conshede! You can probably outdrink me!`,
            ],
        ],
    );
    player.sendMessage("Congratulations! You have completed the Revellers' trial.");
    hasWon();
    if (npcNear(player, MANNI, SEES_AS_FAR_AS)) {
        await dialogue(
            [player, { npc: manni, key: 'manni' }],
            [
                manni => [
                    Mood.neutral,
                    `I jusht can't (hic) believe it! Thatsh shome mighty fine drinking legs you got! Anyone who can drink like THAT getsh my vote atta consh.. counsh... gets my vote!`,
                ],
            ],
        );
    }
};

const isDrunkDown = async (player: Player, manni: Npc): Promise<void> => {
    player.outgoingPackets.shakeCamera(...REELS);
    const isThere = await waitsThere(player, 5);
    if (isThere) {
        await dialogue(
            [player, { npc: manni, key: 'manni' }],
            [
                player => [Mood.sad, `Ish no' fair! (hic) I canna drink another drop! I alsho feel veddy, veddy ill...`],
                manni => [Mood.neutral, `I guessh I win then ouddaladder! (hic) Niche try, anyway!`],
            ],
        );
    }
    if (activeWorld.playerOnline(player)) {
        player.outgoingPackets.resetCamera();
    }
    if (isThere && npcNear(player, MANNI, SEES_AS_FAR_AS)) {
        await dialogue(
            [player, { npc: manni, key: 'manni' }],
            [manni => [Mood.neutral, `Come back if'n you fanshy a rematch! (hic) Jusht let me have a coffee firsht...`]],
        );
    }
};

export const talkToManni: npcInteractionActionHandler = async ({ player, npc }) => {
    const says = (tree: DialogueTree): Promise<boolean> => dialogue([player, ...bothAs(npc, 'manni')], tree);
    if (isFremennik(player)) {
        await says([
            player => [Mood.neutral, `Howdy!`],
            manni => [Mood.quiz, `Hey! It's ${fremennikName(player)}! Let me buy you a drink!`],
            execute(() => giveOrDrop(player, { itemId: gameId('rs:beer'), amount: 1 })),
            manni => [Mood.neutral, `There ya go! Anyone who can drink like you earns my respect!`],
        ]);
        return;
    }
    if (!isUnderWay(player)) {
        await says([
            player => [Mood.happy, `Hello there!`],
            manni => [
                Mood.neutral,
                `Do not think me rude outerlander, but our customs forbid me talking to you. All contact with outerlanders must be vetted by our chieftain, Brundt.`,
            ],
            player => [Mood.neutral, `Where is this Brundt?`],
            manni => [Mood.neutral, `He is standing just over there. He will speak for the tribe.`],
        ]);
        return;
    }
    let isForHisTrial = false;
    await says(orOfTheFlower(player, MANNI, [execute(() => (isForHisTrial = true))]));
    if (!isForHisTrial) {
        return;
    }
    const state = trialOf(player, 'manni');
    if (state === 'won') {
        await says([
            player => [Mood.quiz, `So I can rely on your vote at the council?`],
            manni => [Mood.happy, `Absholutely! (hic) You're one mighty drinker!`],
        ]);
    } else if (!state) {
        await says(challenges(player));
    } else if (!player.inventory.has(KEG)) {
        await says([
            player => [Mood.quiz, `What do I have to do to earn your vote again?`],
            manni => [
                Mood.neutral,
                `Beat me in a drinking contest! Grab a keg of beer from that table near the bar, and come back here with it.`,
            ],
            player => [Mood.neutral, `Oh yeah. Okay, I will do.`],
        ]);
    } else {
        let isReady = false;
        await says([
            manni => [Mood.neutral, `Ah, I see you have your keg of beer. Are we ready to drink against each other?`],
            options => [
                `Yes`,
                [execute(() => (isReady = true))],
                `No`,
                [
                    player => [Mood.neutral, `I'm not quite ready yet...`],
                    manni => [
                        Mood.neutral,
                        `Want to line your stomach with some food or something, huh outerlander? Come back to me when you're ready to drink.`,
                    ],
                ],
            ],
        ]);
        if (isReady) {
            await match(player, npc);
        }
    }
};

/** The weak beer into Manni's own keg: under his eyes, unless something draws them away. */
export const changesBeer: itemOnItemActionHandler = async ({ player }) => {
    if (!isInLonghall(player.position)) {
        player.sendMessage('You can only use the beerkeg in the Fremennik Longhall.');
        return;
    }
    const manni = npcNear(player, MANNI, SEES_AS_FAR_AS);
    if (!stateOf(player).crackerInPipe && manni) {
        await dialogue(
            [player, { npc: manni, key: 'manni' }],
            [
                manni => [
                    Mood.angry,
                    `Thinking of cheating my test, outerlander? I don't think so! You drink that keg fairly, or not at all! Don't let me catch you cheating!`,
                ],
                player => [Mood.neutral, `I'm going to have to find some way to distract this guy while I cheat...`],
            ],
        );
        return;
    }
    player.sendMessage('You hear a loud bang from outside. It echoes through the drain.');
    activeWorld.playLocationSound(BANG_AT, player.instance.instanceId, BANG, 1, SEES_AS_FAR_AS, SEES_AS_FAR_AS);
    if (!(await waitsThere(player, 0)) || !player.inventory.has(KEG) || player.removeFirstItem(WEAK_KEG) === -1) {
        return;
    }
    player.sendMessage('You empty the keg and refill it with low alcohol beer.');
    update(player, { hasWeakBeer: true });
    for (const key of [MANNI, THORA, BRUNDT, ...DRINKERS]) {
        const drinker = npcNearTile(player, MIDDLE_OF_THE_HALL, key, SEES_AS_FAR_AS);
        drinker?.say('What was THAT?');
        drinker?.face(DRAIN);
    }
};

/** Nobody has two, and the one on the table is for whoever he is to drink with. */
export const kegGuarded = (player: Player, itemId: number, { position }: WorldItem): string[] | undefined => {
    if (itemId !== gameId(KEG)) {
        return undefined;
    }
    if (player.inventory.has(KEG) || player.bank.has(KEG)) {
        return ['You already have a keg of beer.'];
    }
    if (!position.equals(HIS_KEG_AT) || (isUnderWay(player) && trialOf(player, 'manni') === 'started')) {
        return undefined;
    }
    const manni = npcNear(player, MANNI, SEES_AS_FAR_AS);
    if (manni) {
        void dialogue(
            [player, { npc: manni, key: 'manni' }],
            isFremennik(player)
                ? [manni => [Mood.angry, `Hey, ${fremennikName(player)}! Go buy your own beer! That keg belongs to me!`]]
                : [manni => [Mood.angry, `Hey outerlander! I don't take kindly to people coming here and stealing my beer!`]],
        );
    }
    return [];
};
