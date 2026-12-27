import { questProgressOf, questStageReached } from '@engine/action/hook/hook-filters';
import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { takeOne } from '@plugins/items/take-one';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { isStaggering } from './round';
import { BOOT, BUCKET, CURE, QUEST_ID, Stage, TEAS, WATER, stageOf } from './stages';

/**
 * What is said to Skippy and by him. The water, the tea and the cure are OSRS recording 3299's, their faces too (t17372 to t17454); he walks on under it all.
 * The talk afterwards is recording 468's, words and faces (t872 to t884).
 *
 * UNVERIFIED (MF-187): what the recordings do not show, by OSRS's transcripts alone: his tale, the talk of whoever comes without what he waits for, the
 * recipe, "Sober-Up" at one who is wet already, and the faces to all of it; that a cup is kept by him like the bowl, which 3299 has gone with
 * the tea; and that "strumbled", which only one of the two wikis has so, is a slip. A recording or a film of any of it would settle that part.
 */
const RECIPE_KNOWN_FROM = 'rs:plague_city';

/** A talk with him: nothing in it makes him stop or turn. */
const speaks = (player: Player, npc: Npc, tree: DialogueTree): Promise<boolean> =>
    dialogue([player, { npc, key: 'skippy', minds: 'no' }], tree);

// ---- the water

const SPLASH = { id: 456, height: 50, delay: 3 };
const DRENCH = { animation: { id: 2771, delay: 2 }, sound: 'rs:sound/skippy_bucket', heardAfter: 30, heardWithin: 10 } as const;

const BREATH_TICKS = 2;

const drenched: DialogueTree = [
    skippy => [Mood.angry, `Ahhhhhhhhhhgh! That's cold! Are you trying to kill me?`],
    player => [Mood.happy, `Nope, just sober you up. Memory coming back yet?`],
    skippy => [Mood.angry, `No. But I could do with a bowl of tea to warm myself up a bit. Go grab me one and we'll talk.`],
    player => [Mood.neutral, `Any particular type of tea?`],
    skippy => [Mood.neutral, `Nettle for preference. Just make sure it's hot.`],
    skippy => [Mood.angry, `And don't throw it at me!`],
    player => [Mood.quiz, `What's your problem? You're all clean now.`],
];

/** From wherever the player stands, and two ticks later he has found his breath. */
const throwsWater = async (player: Player, npc: Npc): Promise<void> => {
    if (!(await speaks(player, npc, [player => [Mood.happy, `Hey, Skippy!`], skippy => [Mood.quiz, `What?`]]))) {
        return;
    }
    if (stageOf(player) !== Stage.drunk || !takeOne(player, WATER)) {
        return;
    }
    giveOrDrop(player, { itemId: gameId(BUCKET), amount: 1 });
    player.setQuestProgress(QUEST_ID, Stage.damp);
    player.face(npc.position);
    player.playAnimation(DRENCH.animation);
    npc.playGraphics(SPLASH);
    activeWorld.playLocationSound(
        npc.position,
        npc.instance.instanceId,
        DRENCH.sound,
        1,
        DRENCH.heardWithin,
        DRENCH.heardWithin,
        DRENCH.heardAfter,
    );
    if (await waitsThere(player, BREATH_TICKS - 1)) {
        await speaks(player, npc, drenched);
    }
};

export const sobersUp: npcInteractionActionHandler = async ({ player, npc }) => {
    if (stageOf(player) !== Stage.drunk) {
        await speaks(player, npc, [
            player => [Mood.neutral, `I think he's sober enough. And I don't want to use another bucket of water.`],
        ]);
        return;
    }
    if (!player.hasItemInInventory(WATER)) {
        await speaks(player, npc, [player => [Mood.neutral, `You know, I could shock him out of it if I could find some cold water...`]]);
        return;
    }
    let isDecided = false;
    await speaks(player, npc, [
        player => [Mood.neutral, `Well, I could dump this bucket of water over him. That would sober him up a little...`],
        options => [
            `Throw the water!`,
            [
                execute(() => {
                    isDecided = true;
                }),
            ],
            `I think I'll leave it for now.`,
            [player => [Mood.neutral, `I think I'll leave it for now.`]],
        ],
    ]);
    if (!isDecided) {
        return;
    }
    if (isStaggering(npc)) {
        player.sendMessage('He seems to be moving too fast, try again when he has stumbled to a halt.');
        return;
    }
    await throwsWater(player, npc);
};

// ---- the tea

const DRINKS_FOR_TICKS = 4;
const makeIt = (grindWith: string): DialogueTree => [
    skippy => [Mood.neutral, `Grind the chocolate with a ${grindWith}.`],
    skippy => [Mood.neutral, `Add the chocolate powder to the milk, then add the snape grass.`],
    skippy => [Mood.neutral, `Then bring it here and I will drink it.`],
];

const hasAHangover = (player: Player): DialogueTree => [
    skippy => [Mood.sad, `Ohhhhh...`],
    player => [Mood.quiz, `What? What's wrong?`],
    skippy => [Mood.sad, `Not so loud...I think I have a hangover...`],
    player => [Mood.neutral, `Great...Well, I doubt you can remember anything through a hangover. What a waste of nettle tea...`],
    skippy => [Mood.angry, `Hey! A little sympathy here?`],
    skippy => [Mood.sad, `Owwowwoww... must remember not to shout...`],
    skippy => [Mood.sad, `Look, I do know a hangover cure. If you can get me a bucket of the stuff I think I'll be ok.`],
    ...(questStageReached(questProgressOf(player, RECIPE_KNOWN_FROM), 'complete')
        ? ([
              player => [Mood.quiz, `Wait... is this cure a bucket of chocolate milk and snape grass?`],
              skippy => [Mood.happy, `Yes! That's the stuff!`],
              player => [Mood.neutral, `Ahhh. Yes, I've made some of that stuff before. I should be able to get you some, no problem.`],
          ] satisfies DialogueTree)
        : ([
              player => [Mood.quiz, `So what is it you need?`],
              skippy => [Mood.neutral, `A bucket of milk with chocolate ground into it, with a handful of snape grass thrown in on top.`],
              player => [Mood.quiz, `What? Run that past me again?`],
              skippy => [Mood.neutral, `Take a bucket of milk, a bar of chocolate and some snape grass.`],
              ...makeIt('mortar and pestle'),
              skippy => [Mood.neutral, `The end, and we all live happily ever after. Got it?`],
          ] satisfies DialogueTree)),
];

const teaCarried = (player: Player): string | undefined => TEAS.find(tea => player.hasItemInInventory(tea));

/** His box stands by itself, with the tea in it and nothing to click, and the tea is gone in the tick he feels it. */
const givesTea = async (player: Player, npc: Npc, tea: string): Promise<void> => {
    const heard = await speaks(player, npc, [
        player => [Mood.neutral, `I've come to give you your tea.`],
        skippy => [Mood.happy, `Excellent! I was thinking I was going to freeze out here!`],
    ]);
    if (!heard || stageOf(player) !== Stage.damp || !player.hasItemInInventory(tea)) {
        return;
    }
    await dialogue([player], [item => [tea, `Skippy drinks the tea and clutches his forehead in pain.`]], { held: true });
    if (!(await waitsThere(player, DRINKS_FOR_TICKS - 1)) || !takeOne(player, tea)) {
        player.interfaceState.closeAllSlots();
        return;
    }
    player.setQuestProgress(QUEST_ID, Stage.hungover);
    await speaks(player, npc, hasAHangover(player));
};

const waitsForTea: DialogueTree = [
    player => [Mood.happy, `Hey, Skippy!`],
    skippy => [Mood.angry, `Gaah! Don't drench me again!`],
    player => [Mood.neutral, `Hey! I only did that once! Try not to be such a big baby!`],
    skippy => [Mood.neutral, `So what are you here for then?`],
];
const STILL_COLD: DialogueTree = [
    player => [Mood.neutral, `No real reason. I just thought I would check up on you is all.`],
    skippy => [Mood.neutral, `Well, I'm still wet, still cold and still waiting on that nettle tea.`],
];

// ---- the cure, and what it was

const wakesWithAHead: DialogueTree = [
    player => [Mood.happy, `Hey, Skippy!`],
    skippy => [Mood.angry, `Egad! Don't you know not to shout around a guy with a hangover?`],
    skippy => [Mood.sad, `Ahhhhhg...No more shouting for me...`],
    skippy => [Mood.sad, `What is it anyway?`],
];

const hisMemory: DialogueTree = [
    skippy => [Mood.happy, `Gimme!`],
    text => `Skippy chugs the hangover cure... very impressive.`,
    skippy => [Mood.happy, `Ahhhhhhhhhhhhhhh...`],
    skippy => [Mood.happy, `Much better...`],
    player => [Mood.quiz, `Feeling better?`],
    skippy => [Mood.happy, `Considerably.`],
    player => [Mood.quiz, `Then tell me where the mudskippers are!`],
    skippy => [Mood.sad, `I wish you wouldn't go looking for them. Those vicious killers will tear you apart.`],
    skippy => [Mood.sad, `It's all becoming clear to me now...`],
    skippy => [Mood.sad, `I was fishing using a Fishing Explosive...`],
    player => [Mood.quiz, `A Fishing Explosive?`],
    skippy => [Mood.neutral, `Well, Slayer Masters sell these highly volatile potions for killing underwater creatures.`],
    skippy => [Mood.shifty, `If you don't feel like lobbing a net about all day you can use them to fish with...`],
    skippy => [Mood.sad, `But this time I was startled by what I thought was a giant mudskipper.`],
    skippy => [Mood.sad, `What it was, infact, was a...`],
    skippy => [Mood.neutral, `Dramatic Pause...`],
    skippy => [Mood.scared, `A Mogre!`],
    player => [Mood.quiz, `What exactly is a Mogre?`],
    skippy => [Mood.sad, `A Mogre is a type of Ogre that spends most of its time underwater.`],
    skippy => [Mood.sad, `They hunt giant mudskippers by wearing their skins and swimming close until they can attack them.`],
    skippy => [
        Mood.sad,
        `When I used the Fishing Explosive I scared off all the fish, and so the Mogre got out of the water to express its extreme displeasure.`,
    ],
    skippy => [Mood.sad, `With an iron mace.`],
    player => [Mood.quiz, `I take it the head injury is responsible for the staggering and yelling?`],
    skippy => [Mood.happy, `No, no.`],
    skippy => [Mood.happy, `My addiction to almost-lethal alcohol did that.`],
    skippy => [Mood.sad, `But if you are set on finding these Mogres just head south from here until you find Mudskipper Point.`],
    player => [Mood.neutral, `The mudskipper-eating monsters are to be found at Mudskipper point?`],
    player => [Mood.shock, `Shock!`],
    player => [Mood.neutral, `Thanks. I'll be careful.`],
];

/** The cure is his, and the miniquest done, as the player says that they have it: no scroll, no points, no jingle. */
const givesCure = async (player: Player, npc: Npc): Promise<void> => {
    const heard = await speaks(player, npc, wakesWithAHead);
    if (!heard || stageOf(player) !== Stage.hungover || !takeOne(player, CURE)) {
        return;
    }
    player.setQuestProgress(QUEST_ID, 'complete');
    await speaks(player, npc, [
        player => [Mood.happy, `Well Skippy, you will no doubt be glad to hear that I got you your hangover cure!`],
        ...hisMemory,
    ]);
};

const HOW_AGAIN = `How do I make that hangover cure again?`;
const asksAgain: DialogueTree = [
    player => [Mood.neutral, `I just came back to ask you something.`],
    skippy => [Mood.quiz, `What?`],
    options => [
        HOW_AGAIN,
        [
            player => [Mood.quiz, HOW_AGAIN],
            skippy => [Mood.sad, `Give me strength...Here's what you do. Pay attention!`],
            skippy => [Mood.neutral, `You take a bucket of milk, a bar of chocolate and some snape grass.`],
            ...makeIt('pestle and mortar'),
            skippy => [Mood.neutral, `Are you likely to remember that or should I go get some crayons and draw you a picture?`],
            player => [Mood.angry, `Hey! I remember it now, ok! See you in a bit.`],
        ],
        `Why do they call you 'Skippy'?`,
        [
            player => [Mood.quiz, `Why do they call you Skippy?`],
            skippy => [Mood.neutral, `I think it may have something to do with my near-constant raving about mudskippers.`],
            skippy => [Mood.neutral, `That or it's something to do with that time with the dress and the field full of daisies...`],
        ],
    ],
];

// ---- before, and afterwards

const hisTale: DialogueTree = [
    player => [Mood.quiz, `Are you all right? You seem a little...incoherent.`],
    skippy => [
        Mood.drunk,
        `Inc'hearnt? Inc'herant! You...you...with yer fancy book-lernin' words. You'd be more than inc'herant if youd seen...`,
    ],
    skippy => [Mood.drunk, `(Dramatic pause)`],
    skippy => [Mood.drunk, `THEM!`],
    options => [
        `I'm sure I would as well.`,
        [
            player => [Mood.neutral, `I'm sure I would as well.`],
            player => [Mood.neutral, `I'm going over here to talk to non-crazy people now.`],
            skippy => [Mood.drunk, `Yeah? Yeah? Well when THEY come floppin' into your house and eat your furniture you'll be sorry!`],
        ],
        `Who are (Dramatic pause) THEY?`,
        [
            player => [Mood.neutral, `Who are`],
            player => [Mood.neutral, `(Dramatic pause)`],
            player => [Mood.quiz, `THEY?`],
            skippy => [
                Mood.drunk,
                `They! Those bloodthirsty, flesh-tearing devils! They are the reason I'm out here every day hurlin' bottles into the sea!`,
            ],
            skippy => [Mood.drunk, `They are the reason I've lost everything, except the horrifying memory of what THEY look like...`],
            player => [Mood.quiz, `And what do THEY look like?`],
            skippy => [Mood.drunk, `Mudskippers!`],
            player => [Mood.quiz, `Mudskippers?`],
            skippy => [Mood.drunk, `Aye, Mudskippers! Those ferocious, ravening, evil, beady-eyed terrors of the deep!`],
            player => [Mood.neutral, `I...see...`],
            skippy => [
                Mood.drunk,
                `I was ambushed by them way back, see. They got the drop on me...I can't remember where, somewhere around here though.`,
            ],
            player => [Mood.quiz, `These would be the mudskippers, right?`],
            skippy => [
                Mood.drunk,
                `Aye! The mudskippers! Huge they were! Ten feet of glistening, muddy flesh floppin' towards me with white foam flying from their gnashing fangs!`,
            ],
            skippy => [
                Mood.drunk,
                `I fought them up and down the beach, with the tide rising and more of them leaping towards me with cutlasses drawn!`,
            ],
            player => [Mood.neutral, `This is fascinating, but I have to be...`],
            skippy => [
                Mood.drunk,
                `Shut yer' word-hole and listen! I can't remember all the details, as I'm sure they must have hit me quite hard, but the last thing I remember before it all went black...`,
            ],
            skippy => [Mood.drunk, `...was one of those devils rearing over me, its eyes glowin' red with the fires of hell!`],
            player => [Mood.neutral, `Fires of hell...right. I believe you.`],
            skippy => [Mood.drunk, `No you don't! You think I'm crazy, like all the rest! Well, if I'm crazy, how did I get these?`],
            player => [Mood.quiz, `Get what?`],
            text =>
                `Skippy shows you what appears to be massive bite scars on his legs. You're no expert, but they look like... giant mudskipper bites!`,
            player => [Mood.shock, `Giant mudskipper bites! Where did you get those?`],
            skippy => [
                Mood.drunk,
                `I can't remember... I've been drinking to forget the horror, and all I seem to have forgotten is where it all happened...`,
            ],
            player => [Mood.neutral, `Hmmm...I suppose if I sober you up you may well start to recall.`],
            skippy => [Mood.drunk, `You'll have a job. I've been drinking this for a week.`],
            player => [Mood.quiz, `'Captain Braindeath's Extra Strength Rum/Drain Cleaner. Now 50% more debilitating'?`],
            skippy => [Mood.drunk, `It's the extra sheep tranquilizers that gives it that added kick!`],
            player => [Mood.neutral, `Stay here and I'll be right back. Try not to move. Or go near any open flames.`],
        ],
    ],
];

const afterwards: DialogueTree = [
    player => [Mood.happy, `Hey, Skippy.`],
    skippy => [Mood.happy, `Hey you!`],
    player => [Mood.quiz, `How do I annoy the Mogres again?`],
    skippy => [
        Mood.neutral,
        `Go south to Mudskipper Point and lob a Fishing Explosive into the sea. You can grab them from the Slayer masters.`,
    ],
    player => [Mood.neutral, `Thanks! So, what are you going to do now?`],
    skippy => [
        Mood.happy,
        `Well, I was planning on continuing my hobby of wandering up and down this bit of coastline, bellowing random threats and throwing bottles.`,
    ],
    skippy => [Mood.happy, `And you?`],
    player => [
        Mood.happy,
        `I was planning on wandering up and down the landscape, bugging people to see if they had mindblowingly dangerous quests for me to undertake.`,
    ],
    skippy => [Mood.happy, `Well, good luck with that!`],
    player => [Mood.happy, `You too!`],
    skippy => [Mood.shifty, `Weirdo...`],
    player => [Mood.shifty, `Loony...`],
];

export const talkToSkippy: npcInteractionActionHandler = async ({ player, npc }) => {
    switch (stageOf(player)) {
        case Stage.drunk:
            await speaks(player, npc, hisTale);
            return;
        case Stage.damp: {
            const tea = teaCarried(player);
            if (!tea) {
                await speaks(player, npc, [...waitsForTea, ...STILL_COLD]);
            } else if (await speaks(player, npc, waitsForTea)) {
                await givesTea(player, npc, tea);
            }
            return;
        }
        case Stage.hungover:
            await (player.hasItemInInventory(CURE) ? givesCure(player, npc) : speaks(player, npc, [...wakesWithAHead, ...asksAgain]));
            return;
        default:
            await speaks(player, npc, afterwards);
    }
};

/** What he waits for, put into his hands: the water and the tea without a greeting before it (3299, t17406), and his boot at any time. */
export const useOnSkippy: itemOnNpcActionHandler = async ({ player, npc, item }) => {
    const stage = stageOf(player);
    const isIt = (key: string): boolean => item.itemId === gameId(key);
    const tea = TEAS.find(isIt);
    if (stage === Stage.drunk && isIt(WATER)) {
        await throwsWater(player, npc);
    } else if (stage === Stage.damp && tea) {
        await givesTea(player, npc, tea);
    } else if (stage === Stage.hungover && isIt(CURE)) {
        await givesCure(player, npc);
    } else if (isIt(BOOT) && takeOne(player, BOOT)) {
        await speaks(player, npc, [skippy => [Mood.happy, `Thanks! Now I have two right boots!`]]);
    } else {
        player.sendMessage('Nothing interesting happens.');
    }
};
