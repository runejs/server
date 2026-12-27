import type { ItemOnNpcAction } from '@engine/action/pipe/item-on-npc.action';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { schedule } from '@engine/world/task';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { solvesPuzzle } from './ritual';
import { FILLIMAN, FILLIMAN_AT, FUNGUS, JOURNAL, MIRROR, SPELL, Stage, reach, stageOf, stepsOn, understandsGhosts } from './stages';

/**
 * Filliman Tarlock at his camp: one for everybody, who answers each by their own stage (the coordinator, 27 December 2026; so has Lost City).
 * He comes when somebody would go into his grotto and it is not time yet. UNVERIFIED (CQ-113), all of it.
 */
const STANDS_FOR = 100;
const APPEARS = 'rs:sound/ghast_appear';

export const talksWith = (player: Player, filliman: Npc | string, tree: DialogueTree): Promise<boolean> =>
    dialogue([player, { npc: filliman, key: 'filliman' }], tree);

export const atHisCamp = (): Npc | undefined =>
    activeWorld.findNpcsByKey(FILLIMAN).find(npc => npc.exists && npc.position.equals(FILLIMAN_AT));

/** Who is talking with him. */
const hearing = new WeakMap<Player, Npc>();
const HEARD_WITHIN = 11;
const isHeard = (filliman: Npc): boolean =>
    activeWorld.findNearbyPlayers(FILLIMAN_AT, HEARD_WITHIN, filliman.instance.instanceId).some(player => hearing.get(player) === filliman);

/** For as long as somebody hears him he does not go from before them. */
const goesInTime = async (filliman: Npc): Promise<void> => {
    await schedule(STANDS_FOR);
    while (filliman.exists && isHeard(filliman)) {
        await schedule(1);
    }
    if (filliman.exists) {
        filliman.despawn();
    }
};

/** He is there for the player, come now or before. */
export const comes = async (player: Player): Promise<Npc> => {
    const present = atHisCamp();
    if (present) {
        return present;
    }
    const filliman = await activeWorld.spawnNpc(FILLIMAN, FILLIMAN_AT.copy(), 'SOUTH', 0, null, { respawn: false });
    filliman.face(player);
    player.playSound(APPEARS);
    void goesInTime(filliman);
    return filliman;
};

/** Holds him there for as long as this goes on with the player. */
export const whileHeard = async (player: Player, filliman: Npc, talk: () => Promise<unknown>): Promise<void> => {
    hearing.set(player, filliman);
    try {
        await talk();
    } finally {
        hearing.delete(player);
    }
};

const MOANS: DialogueTree[number] = filliman => [Mood.sad, `Ahhrs Oooohh arhhhhAHhhh.`];
/** Whoever does not wear the amulet is told so each time, in the words Lost City has for the first time alone (the coordinator, 27 December 2026). */
export const notUnderstood: DialogueTree = [MOANS, player => [Mood.quiz, `I just cannot understand you!`]];

const thanks: DialogueTree = [player => [Mood.neutral, `Ok, thanks.`]];
const thanksThen: DialogueTree = [player => [Mood.quiz, `Ok thanks.`]];

const firstMoans = (player: Player): DialogueTree => [
    text => `A shifting apparition appears in front of you.`,
    filliman => [Mood.neutral, `Cannot wake up... Where am I?`],
    player => [Mood.neutral, `Huh? What's this?`],
    filliman => [Mood.neutral, `What did I write down now? Put it in the knot hole.`],
    execute(() => stepsOn(player, Stage.enteredSwamp, Stage.onlyMoans)),
    MOANS,
    player => [Mood.quiz, `Huh! Now you're just not making any sense at all! I just cannot understand you!`],
];

const heard = (player: Player) => execute(() => reach(player, Stage.spokeWithFilliman));

const asksAGhost = (player: Player): DialogueTree => [
    options => [
        `I'm wearing an amulet of ghost speak!`,
        [
            player => [Mood.neutral, `I'm wearing an amulet of ghost speak!`],
            filliman => [Mood.neutral, `Why you poor fellow, have you passed away and you want to send a message back to a loved one?`],
            player => [Mood.neutral, `Err.. Not exactly...`],
            filliman => [
                Mood.sad,
                `You have come to haunt my dreams until I pass on your message to a dearly loved one. I understand. Pray, tell me who would you like me to pass a message on to?`,
            ],
            player => [Mood.neutral, `Ermm, you don't understand... It's just that..`],
            filliman => [Mood.sad, `Yes!`],
            player => [Mood.neutral, `Well, please don't be upset or anything... But you're the ghost!`],
            filliman => [Mood.sad, `Don't be silly now! That in no way reflects the truth!`],
            heard(player),
            leadTo(asksAGhost),
        ],
        `How long have you been a ghost?`,
        [
            player => [Mood.neutral, `How long have you been a ghost?`],
            filliman => [Mood.sad, `What?! Don't be preposterous! I'm not a ghost! How could you say something like that?`],
            player => [Mood.neutral, `But it's true, you're a ghost... well, at least that is to say, you're sort of not alive anymore.`],
            filliman => [
                Mood.sad,
                `Don't be silly, I can see you, I can see that tree.\nIf I were dead, I wouldn't be able to see anything..\nWhat you say just doesn't reflect the truth.\nYou'll have to try harder to pull one over on me!`,
            ],
            heard(player),
            leadTo(asksAGhost),
        ],
        `What's it like being a ghost?`,
        [
            player => [Mood.neutral, `What's it like being a ghost?`],
            filliman => [
                Mood.sad,
                `Oh, it's quite.... Oh... Trying to catch me out were you! Anyone can clearly see that I am not a ghost!`,
            ],
            player => [
                Mood.neutral,
                `But you are a ghost, look at yourself! I can see straight through you! You're as dead as this swamp! Err... No offence or anything...`,
            ],
            filliman => [
                Mood.sad,
                `No I won't take offence because I'm not dead and I'm afraid you'll have to come up with some pretty conclusive proof before I believe it. What a strange dream this is.`,
            ],
            heard(player),
            leadTo(asksAGhost),
        ],
        `Ok, thanks.`,
        thanks,
    ],
];

const firstTalk = (player: Player): DialogueTree => [
    text => `A shifting apparition appears in front of you.`,
    player => [Mood.quiz, `Hello?`],
    filliman => [Mood.shock, `Oh, I understand you! At last, someone who doesn't just mumble. I understand what you're saying!`],
    ...asksAGhost(player),
];

const plans = (player: Player): DialogueTree => [
    options => [
        `Being dead, what options do you think you have?`,
        [
            player => [
                Mood.happy,
                `Being dead, what options do you think you have? I'm not trying to be rude or anything, but it's not like you have many options is it? I mean, it's either up or down for you isn't it?`,
            ],
            filliman => [
                Mood.sad,
                `Hmm, well you're a poetic one aren't you. Your material world logic stands you in good stead... If you're standing in the material world...`,
            ],
            leadTo(plans),
        ],
        `So, what's your plan?`,
        [
            player => [Mood.neutral, `So, what's your plan?`],
            filliman => [
                Mood.sad,
                `In my former incarnation I was Filliman Tarlock, a great druid of some power. I spent many years in this place, which was once a forest and I would wish to protect it as a nature spirit.`,
            ],
            leadTo(plans),
        ],
        `Well, good luck with that.`,
        [
            player => [Mood.neutral, `Well, good luck with that.`],
            filliman => [Mood.sad, `Won't you help me to become a nature spirit? I could really use your help!`],
            leadTo(plans),
        ],
        `How can I help?`,
        [leadTo(howToHelp)],
        `Ok, thanks.`,
        thanksThen,
    ],
];

const howToHelp = (player: Player): DialogueTree => [
    player => [Mood.neutral, `How can I help?`],
    filliman => [
        Mood.sad,
        `Will you help me to become a nature spirit? The directions for becoming one are a bit vague, I need three things but I know how to get one of them. Perhaps you can help collect the rest?`,
    ],
    player => [Mood.neutral, `I might be interested, what's involved?`],
    filliman => [
        Mood.sad,
        `Well, the book says, that I need, and I quote:-\n'Something with faith', 'something from nature' and\n'something of the 'spirit-to-become' freely given'. Hmm, I\nknow how to get something from nature.`,
    ],
    player => [Mood.neutral, `Well, that does seem a bit vague.`],
    filliman => [
        Mood.sad,
        `Hmm, it does and I could understand if you didn't want to help. However, if you could perhaps at least get the item from nature, that would be a start. Perhaps we can figure out the rest as we go along.`,
    ],
    // With the box, as he hands it over: whoever is called away after it has the spell and the stage alike
    execute(() => {
        if (stageOf(player) === Stage.givenJournal) {
            reach(player, Stage.hasSpell);
            giveOrDrop(player, { itemId: gameId(SPELL), amount: 1 });
        }
    }),
    item => [SPELL, `The druid produces a small sheet of papyrus with some writing on it.`],
    filliman => [
        Mood.sad,
        `This spell needs to be cast in the swamp after you have been blessed. I'm afraid you'll need to go to the temple to the North and ask a member of the clergy to bless you.`,
    ],
    player => [Mood.neutral, `Blessed, what does that do?`],
    filliman => [
        Mood.sad,
        `It is required if you're to cast this druid spell. Once you've cast the spell, you should find something from nature. Bring it back to me and then we'll try to figure out the other things we need.`,
    ],
];

const anotherSpell = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Could I have another bloom scroll please?`],
    ...(player.inventory.has(SPELL)
        ? [((filliman: unknown) => [Mood.neutral, `You've already got one! You don't need two!`]) as DialogueTree[number]]
        : ([
              filliman => [Mood.neutral, `Sure, but please look after this one.`],
              execute(() => giveOrDrop(player, { itemId: gameId(SPELL), amount: 1 })),
              item => [SPELL, `The spirit of Filliman Tarlock gives you another bloom spell.`],
          ] as DialogueTree)),
];
const orAnother = (player: Player): DialogueTree => (player.inventory.has(SPELL) ? [] : anotherSpell(player));

const puzzle = (player: Player): DialogueTree => [
    options => [
        `What are the things that are needed?`,
        [
            player => [Mood.neutral, `What are the things that are needed again?`],
            filliman => [
                Mood.neutral,
                `The three things are: 'Something with faith', 'something from nature' and 'something of the spirit-to-become freely given'.`,
            ],
            player => [Mood.neutral, `Ok, and 'something from nature' is the mushroom from the bloom spell you gave me?`],
            filliman => [
                Mood.neutral,
                `Yes, that's correct, that seems right to me. The other things we need are 'something with faith' and 'something of the spirit-to-become freely given.`,
            ],
            player => [Mood.neutral, `Do you have any ideas what those things are?`],
            filliman => [Mood.neutral, `I'm sorry my friend, but I do not.`],
            leadTo(puzzle),
        ],
        `What should I do when I have those things?`,
        [
            player => [Mood.neutral, `What should we do when we have those things?`],
            filliman => [
                Mood.neutral,
                `Ah yes, I looked this up. It says,.. 'to arrange upon three rocks around the spirit-to-become...'. Then I must cast a spell. As you can see, I've already placed the rocks. I must have planned to do this before I died!`,
            ],
            player => [Mood.neutral, `Can we just place the components on any rock?`],
            filliman => [
                Mood.neutral,
                `Well, the only thing the journal says is that 'something with faith stands south of the spirit-to-become', but I'm so confused now I don't really know what that means. Oh, if only I had all my faculties!`,
            ],
            leadTo(puzzle),
        ],
        `I think I've solved the puzzle!`,
        [
            player => [Mood.neutral, `I think I've solved the puzzle!`],
            filliman => [
                Mood.neutral,
                `Oh really.. Have you placed all the items on the stones? Ok, well, lets try! <col=0000ff>~ The druid attempts to cast a spell. ~`,
            ],
            execute(() => tries.add(player)),
        ],
        `Could I have another bloom scroll please?`,
        [leadTo(anotherSpell)],
        `Ok, thanks.`,
        thanks,
    ],
];
/** Whose talk has ended with the spell to be tried: it goes on when the box is shut. */
const tries = new WeakSet<Player>();

export const comeDown: DialogueTree = [filliman => [Mood.neutral, `Please come down into the grotto, we have much to discuss.`]];

const showsFungus = (player: Player): DialogueTree => [
    filliman => [Mood.neutral, `Did you manage to get something from nature?`],
    ...(player.inventory.has(FUNGUS)
        ? ([
              item => [FUNGUS, `You show the fungus to Filliman.`],
              player => [Mood.neutral, `Yes, I have a fungus here that I picked.`],
          ] as DialogueTree)
        : ([player => [Mood.neutral, `I picked a fungus that grew when I cast the bloom spell.`]] as DialogueTree)),
    filliman => [
        Mood.neutral,
        `Wonderful, the mushroom represents 'something from nature'. Now we need to work out what the other components of the spell are!`,
    ],
    execute(() => stepsOn(player, Stage.pickedFungus, Stage.shownFungus)),
    ...puzzle(player),
];

/** His word at each stage, to one who understands him. */
const talkAt = (player: Player): DialogueTree => {
    const stage = stageOf(player);
    switch (stage) {
        case Stage.enteredSwamp:
        case Stage.onlyMoans:
            return firstTalk(player);
        case Stage.spokeWithFilliman:
            return [
                player => [Mood.neutral, `Hello again!`],
                filliman => [
                    Mood.sad,
                    `Oh, hello there, do you still think I'm dead? It's hard to see how I could be dead when I'm still in the world. I can see everything quite clearly. And nothing of what you say reflects the truth.`,
                ],
                player => [Mood.neutral, `Yes, I do think you're dead and I'll prove it somehow.`],
                ...asksAGhost(player),
            ];
        case Stage.shownMirror:
            return [
                player => [Mood.neutral, `Hello again..`],
                filliman => [
                    Mood.sad,
                    `Oh, hello... Sorry, you've caught me at a bad time, it's just that I've had a sign you see and I need to find my journal.`,
                ],
                player => [Mood.neutral, `Where did you put it?`],
                filliman => [
                    Mood.sad,
                    `Well, if I knew that, I wouldn't still be looking for it. However, I do remember something about a knot? Perhaps I was meant to tie a knot or something?`,
                ],
            ];
        case Stage.givenJournal:
            return [
                filliman => [
                    Mood.sad,
                    `Thanks for the journal, I've been reading it. It looks like I came to a violent and bitter end but that's not really important. I just have to figure out what I am going to do now?`,
                ],
                ...plans(player),
            ];
        case Stage.hasSpell:
            return [
                filliman => [Mood.sad, `Hello there, have you been blessed yet?`],
                player => [Mood.neutral, `No, not yet.`],
                filliman => [Mood.sad, `Well, hurry up!`],
                ...orAnother(player),
            ];
        case Stage.blessed:
            return [
                player => [Mood.neutral, `Hello, I've been blessed but I don't know what to do now.`],
                filliman => [
                    Mood.neutral,
                    `Well, you need to bring 'something from nature', 'something with faith' and 'something of the spirit-to- become freely given.'`,
                ],
                player => [Mood.neutral, `Yeah, but what does that mean?`],
                filliman => [
                    Mood.neutral,
                    `Hmm, it is a conundrum, however, if you use that Bloom spell I gave you, you should be able to get something from nature. Once you have that, we may be able to puzzle the rest out.`,
                ],
                ...orAnother(player),
            ];
        case Stage.castSpell:
            return [
                player => [Mood.neutral, `Hi there, I've cast the spell, but I'm not sure what to do?`],
                filliman => [
                    Mood.neutral,
                    `Well, when you cast the spell, did anything happen? The spell has the ability to grow things within a certain range of the caster. Keep trying until you manage to get something to bloom.`,
                ],
                ...orAnother(player),
            ];
        case Stage.pickedFungus:
            return showsFungus(player);
        case Stage.shownFungus:
            return [
                filliman => [
                    Mood.neutral,
                    `Hello again! I don't suppose you've found out what the other components of the Nature spell are have you?`,
                ],
                ...puzzle(player),
            ];
        default:
            return comeDown;
    }
};

/** Talked to at his camp, by whoever has called him or found him there. */
export const talkToFilliman = async ({ player, npc }: Pick<NpcInteractionAction, 'player' | 'npc'>): Promise<void> => {
    const stage = stageOf(player);
    if (stage >= Stage.transformed) {
        player.sendMessage('This spirit seems to ethereal to communicate with.');
        return;
    }
    if (stage < Stage.enteredSwamp) {
        // Nobody whom Drezel has not sent: from before the gate was kept
        player.sendMessage('This spirit seems to be occupied with other-worldly matters.');
        return;
    }
    const isFirst = stage <= Stage.onlyMoans;
    const tree = understandsGhosts(player) ? talkAt(player) : isFirst ? firstMoans(player) : notUnderstood;
    await whileHeard(player, npc, async () => {
        if ((await talksWith(player, npc, tree)) && tries.delete(player)) {
            await solvesPuzzle(player, npc);
        }
        tries.delete(player);
    });
};

const nothingInteresting = (player: Player): void => {
    player.sendMessage('Nothing interesting happens.');
};

const showsMirror = (player: Player): DialogueTree => [
    item => [MIRROR, `You use the mirror on the spirit of the dead Filliman Tarlock.`],
    player => [Mood.neutral, `Here take a look at this, perhaps you can see that you're utterly transparent now!`],
    item => [MIRROR, `The spirit of Filliman reaches forwards and takes the mirror.`],
    filliman => [
        Mood.quiz,
        `Well, that is the most peculiar thing I've ever experienced. This mirror must somehow be dysfunctional. Strange how well it reflects the stagnant swamp behind me, but there is nothing of my own visage apparent.`,
    ],
    player => [
        Mood.neutral,
        `That's because you're dead! Dead as a door nail.. Deader in fact... You bear a remarkable resemblance to worm bait! Err.. No offence...`,
    ],
    filliman => [
        Mood.sad,
        `I think you might be right my friend, though I still feel very much alive. It is strange how I still come to be here and yet I've not turned into a Ghast.`,
    ],
    filliman => [Mood.sad, `It must be a sign... Yes a sign... I must try to find out what it means. Now, where did I put my journal?`],
    execute(() => stepsOn(player, Stage.spokeWithFilliman, Stage.shownMirror)),
];

const givesJournal = (player: Player): DialogueTree => [
    item => [JOURNAL, `You give the journal to Filliman Tarlock.`],
    player => [Mood.neutral, `Here, I found this, maybe you can use it?`],
    filliman => [Mood.happy, `My journal! That should help to collect my thoughts.`],
    item => [
        JOURNAL,
        `~ The spirit starts leafing through the journal. ~\n~ He seems quite distant as he regards the pages. ~ \n~ After some time the druid faces you again. ~`,
    ],
    filliman => [
        Mood.sad,
        `It's all coming back to me now. It looks like I came to a violent and bitter end but that's not important now. I just have to figure out what I am going to do now?`,
    ],
    execute(() => {
        if (player.removeFirstItem(JOURNAL) !== -1) {
            stepsOn(player, Stage.shownMirror, Stage.givenJournal);
        }
    }),
    ...plans(player),
];

/** The mirror and the journal, held out to him; anything else is nothing to him. */
export const showsHim = async ({ player, npc, item }: ItemOnNpcAction): Promise<void> => {
    const stage = stageOf(player);
    const isMirror = item.itemId === gameId(MIRROR);
    if (!isMirror && item.itemId !== gameId(JOURNAL)) {
        nothingInteresting(player);
        return;
    }
    const answer = (): DialogueTree | string => {
        if (!understandsGhosts(player)) {
            return notUnderstood;
        }
        if (isMirror) {
            if (stage < Stage.spokeWithFilliman) {
                return `The spirit doesn't seem interested in this right now.`;
            }
            return stage === Stage.spokeWithFilliman
                ? showsMirror(player)
                : [filliman => [Mood.sad, `Yes, I know, I'm already dead! Thanks for reminding me.`]];
        }
        if (stage < Stage.shownMirror) {
            return [filliman => [Mood.happy, `Oh, keep hold of that, I may need it later.`]];
        }
        return stage === Stage.shownMirror
            ? givesJournal(player)
            : [filliman => [Mood.happy, `Oh, that's handy, it's just what I needed!`], execute(() => void player.removeFirstItem(JOURNAL))];
    };
    const told = answer();
    if (typeof told === 'string') {
        player.sendMessage(told);
        return;
    }
    await whileHeard(player, npc, () => talksWith(player, npc, told));
};
