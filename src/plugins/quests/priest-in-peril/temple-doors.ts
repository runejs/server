import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { onDoorAxis, walkThroughDoubleDoor } from '@plugins/objects/doors/walk-through-door';
import { Mood } from '@plugins/quests/mesanim';
import { Stage, setStage, stageOf } from './stages';

/**
 * The temple's doors: Lost City 377's temple_doors.rs2. Locked until King Roald has sent the player back; whoever is inside can
 * always leave. Two voices answer a knock, one in blue and one in red, as on _YOX1OcqCvI (18 April 2007, 0:29 to 0:43), whose lines
 * break where these do.
 */
const LEAVES = { left: 3489, right: 3490, leftOpen: 3491, rightOpen: 3492 };

/**
 * UNVERIFIED (CQ-69): that a knock is heard. The cache has a knock_knock, made for this quest by its place among the sounds; Lost
 * City plays none, and all five films have talk or music over it. A film with the game's own sound would settle it.
 */
const KNOCK = 'rs:sound/knock_knock';

const blue = (text: string): string => `<col=000080>${text}</col>`;
const redVoice = (text: string): string => `<col=800000>${text}</col>`;

export const openTempleDoors: objectInteractionActionHandler = async ({ player, object }) => {
    const entering = onDoorAxis(player, object);
    if (entering && stageOf(player) < Stage.returnToDrezel) {
        player.sendMessage('This door is securely locked from inside.');
        return;
    }
    await walkThroughDoubleDoor(player, object, LEAVES, entering);
};

const whoAreYou = (player: Player): DialogueTree => [
    text => `You knock at the door...You hear a voice from inside. ${blue('Who are you\nand what do you want?')}`,
    player => [Mood.quiz, `Ummmm.....`],
    options => [
        ...(stageOf(player) === Stage.started ? [`Roald sent me to check on Drezel.`, sentByRoald(player)] : []),
        `Hi, I just moved in next door...`,
        [
            player => [Mood.happy, `Hi, I just moved in next door...`],
            player => [Mood.quiz, `Can I borrow a cup of coffee?`],
            text => blue(`What next door? What's coffee? Who ARE you?`),
        ],
        `I hear this place is of historic interest.`,
        [
            player => [Mood.happy, `I hear this place is of historic interest.`],
            player => [
                Mood.quiz,
                `Can I come in and have a wander around? Possibly look at some antiques or buy something from your gift shop?`,
            ],
            text =>
                `${blue('(Pssst... Hey... Is this place of historic interest?)')} ${redVoice('(I dunno. I guess it\nmight be. Does it matter?)')} ${blue("(I suppose not.) Clear off! You can't come\nin!")}`,
        ],
        `The council sent me to check your pipes.`,
        [
            player => [Mood.happy, `The council sent me to check your pipes.`],
            text =>
                `${blue('They did? Ummm.... (Psst... Are there any pipes in here, you\nreckon?)')} ${redVoice("(I dunno... I don't think so...)")} ${blue("We don't have any thanks!\nBye!")}`,
        ],
    ],
];

const sentByRoald = (player: Player): DialogueTree => [
    player => [Mood.happy, `Roald sent me to check on Drezel.`],
    text =>
        `${blue("(Psst... Hey... Who's Roald? Who's Drezel?)")}${redVoice("(Uh... isn't Drezel that\ndude upstairs? Oh, wait, Roald's the King of Varrock right?)")}${blue("(He is???\nAw man... Hey, you deal with this okay?) He's just coming! Wait a\nsecond!")}${redVoice('Hello, my name is Drevil.')} ${blue('(Drezel!)')} ${redVoice('I mean Drezel. How can\nI help?')}`,
    player => [Mood.neutral, `Well, as I say, the King sent me to make sure everything's okay with you.`],
    text => redVoice(`And, uh, what would you do if everything wasn't okay with me?`),
    player => [Mood.neutral, `I'm not sure. Ask you what help you need I suppose.`],
    text =>
        `${redVoice("Ah, good, well, I don't think...")} ${blue('(Psst... hey... the dog!)')} ${redVoice('OH! Yes, of\ncourse! Will you do me a favour adventurer?')}`,
    options => [
        `Sure.`,
        [
            player => [Mood.neutral, `Sure. I'm a helpful person!`],
            execute(() => setStage(player, Stage.agreedToKillDog)),
            text =>
                redVoice(
                    `HAHAHAHA! Really? Thanks buddy! You see that mausoleum out\nthere? There's a horrible big dog underneath it that I'd like you to\nkill for me! It's been really bugging me! Barking all the time and\nstuff! Please kill it for me buddy!`,
                ),
            player => [Mood.happy, `Okey-dokey, one dead dog coming up.`],
        ],
        `Nope.`,
        [
            player => [Mood.neutral, `Nope. Something about all this is very suspicious...`],
            text => `${redVoice('Get lost then! I have important things to do, as sure as my name is\nDibzil.')} ${blue('(Drezel!)')}`,
        ],
    ],
];

const youAgain = (rest: DialogueTree): DialogueTree => [
    text => `You knock at the door...You hear a voice from inside.${blue('You again?\nWhat do you want now?')}`,
    ...rest,
];

const DOG_ALIVE: DialogueTree = [
    player => [Mood.quiz, `What am I supposed to be doing again?`],
    text =>
        `${blue("Ah! I want you to go kill the horrible dog in the mausoleum for me!\nYou can use the entrance out there. You'll do this for good old\nDelzig, won't ya buddy?")} ${redVoice('(Drezel!)')} ${blue('*cough* for good old Drezel, right\nbuddy?')}`,
];

const DOG_DEAD: DialogueTree = [
    player => [Mood.happy, `I killed that dog for you.`],
    text => `${blue("HAHAHAHAHA! Really? Hey, that's great!")} ${redVoice('Yeah thanks a lot buddy!\nHAHAHAHAHAHA')}`,
    player => [Mood.quiz, `What's so funny?`],
    text =>
        `${blue("HAHAHAHA nothing buddy!\nWe're just so grateful to you! HAHAHA")}\n${redVoice('Yeah, maybe you should go tell the King\nwhat a great job you did buddy! HAHAHA')}`,
];

export const knockAtTempleDoors: objectInteractionActionHandler = async ({ player, object }) => {
    if (!onDoorAxis(player, object)) {
        await walkThroughDoubleDoor(player, object, LEAVES, false);
        return;
    }
    player.playSound(KNOCK);
    const stage = stageOf(player);
    const answer =
        stage === Stage.agreedToKillDog ? youAgain(DOG_ALIVE) : stage === Stage.killedDog ? youAgain(DOG_DEAD) : whoAreYou(player);
    await dialogue([player], answer);
};
