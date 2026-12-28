import { PASS as LETS_PASS } from '@engine/action/hook/action-hook';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { soundIds } from '@engine/world/config/sound-ids';
import type { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { offerChoice } from '@plugins/npcs/extra-choices';
import { DOOR_SWING_TICKS, INVISIBLE_WALL, onTheirTurn, stepThrough } from '@plugins/objects/doors/walk-through-door';
import { Mood } from '@plugins/quests/mesanim';
import type { LandscapeObject } from '@runejs/filestore';
import { callsItQuits } from './bonzo';
import { PASS, Stage, competes, stageOf } from './stages';

/** The contest's ground: Morris at its gate, those who fish there, and Grandpa Jack outside, who won it four years running. */
export const MORRIS = 'rs:morris';
const JACK = 'rs:grandpa_jack';
export const Gate = { left: 47, right: 48, leftOpen: 49, rightOpen: 50 } as const;
const GATE = { x: 2642, left: 3442, right: 3441 };

const showsPass: DialogueTree = [
    item => [PASS, `You show Morris your pass.`],
    morris => [Mood.happy, `Move on through. Talk to Bonzo to enter the competition.`],
];
const hasNone: DialogueTree = [
    options => [
        `I don't have one of them.`,
        [player => [Mood.sad, `I don't have one of them.`], morris => [Mood.neutral, `Oh well. I can't let you past then.`]],
        `What do I need that for?`,
        [
            player => [Mood.confused, `What do I need that for?`],
            morris => [
                Mood.neutral,
                `This is the entrance to the Hemenster fishing competition. It's a high class competition. Invitation only.`,
            ],
        ],
    ],
];

/** The instances whose gate stands open, so that a second player does not open it again. */
const standingOpen = new WeakSet<WorldInstance>();
/** Both leaves out along the fence for two ticks, as recorded (OSRS 1694 t1480 to t1482). */
const swings = async (instance: WorldInstance, { type, orientation }: LandscapeObject): Promise<void> => {
    if (standingOpen.has(instance)) {
        return;
    }
    standingOpen.add(instance);
    const leaf = (objectId: number, x: number, y: number, turned: number): LandscapeObject => ({
        objectId,
        x,
        y,
        level: 0,
        type,
        orientation: turned,
    });
    const shut = [leaf(Gate.left, GATE.x, GATE.left, orientation), leaf(Gate.right, GATE.x, GATE.right, orientation)];
    const open = [
        ...shut.map(({ x, y }) => leaf(INVISIBLE_WALL, x, y, orientation)),
        leaf(Gate.leftOpen, GATE.x + 1, GATE.left, 1),
        leaf(Gate.rightOpen, GATE.x + 2, GATE.left, 1),
    ];
    shut.forEach(object => instance.hideGameObject(object));
    open.forEach(object => instance.spawnGameObject(object));
    await schedule(DOOR_SWING_TICKS);
    // The walls first: on the gate's own tiles, removing them after would remove the gate too
    open.forEach(object => instance.despawnGameObject(object));
    shut.forEach(object => instance.showGameObject(object));
    standingOpen.delete(instance);
};

/**
 * In past Morris, with the pass; and out, which ends a contest that is on.
 *
 * UNVERIFIED (MF-195): that who has won needs it too, as in Lost City 377. OSRS let one in without (1694 t1479), who came for a later quest's fish.
 */
export const goesThroughGate = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const goesIn = player.position.x > GATE.x;
    if (goesIn) {
        const hasPass = player.inventory.has(PASS);
        const heard = await dialogue(
            [player, { npc: MORRIS, key: 'morris' }],
            [morris => [Mood.neutral, `Competition pass please.`], ...(hasPass ? showsPass : hasNone)],
        );
        if (!heard || !hasPass) {
            return;
        }
    } else if (competes(player) && !(await callsItQuits(player))) {
        return;
    }
    await onTheirTurn(player);
    player.playSound(soundIds.openGate);
    void swings(player.instance, object);
    stepThrough(player, new Position(GATE.x + (goesIn ? 0 : 1), object.y, object.level));
};

/** Morris, spoken to by who has a pass; to anybody else he has his ordinary words. */
export const talkToMorris = async ({ player, npc }: NpcInteractionAction): Promise<unknown> => {
    if (!player.inventory.has(PASS)) {
        return LETS_PASS;
    }
    return dialogue(
        [player, { npc, key: 'morris' }],
        [
            player => [Mood.confused, `What are you sitting around here for?`],
            morris => [Mood.neutral, `I'm making sure only those with a competition pass enter the fishing contest.`],
            player => [Mood.happy, `I have one here.`],
            ...showsPass,
        ],
    );
};

const guyOrLady = (player: Player): string => (player.appearance.gender === 0 ? 'guy' : 'lady');
const whoIsJack: DialogueTree[number] = player => [Mood.quiz, `Who's Grampa Jack?`];
export const talkToDave = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    await dialogue(
        [player, { npc, key: 'dave' }],
        [
            dave => [Mood.happy, `Hey ${guyOrLady(player)}! Always nice to see a fresh face!`],
            options => [
                `So you're the champ?`,
                [
                    player => [Mood.quiz, `So you're the champ?`],
                    dave => [
                        Mood.happy,
                        `That's right, ${guyOrLady(player)}! Ain't nobody better at fishing round here than me! That's for sure!`,
                    ],
                ],
                `Can I fish here instead of you?`,
                [
                    player => [Mood.quiz, `Can I fish here instead of you?`],
                    dave => [Mood.neutral, `Sorry ${guyOrLady(player)}! This is my lucky spot!`],
                ],
                `Do you have any tips for me?`,
                [
                    player => [Mood.quiz, `Do you have any tips for me?`],
                    dave => [
                        Mood.neutral,
                        `Why would I help you? I wanna stay the best! I'm not givin' away my secrets like old Grampa Jack does!`,
                    ],
                    whoIsJack,
                    dave => [
                        Mood.neutral,
                        `You really have no clue do you! He won this competition four years in a row! He lives in the house just outside the gate.`,
                    ],
                ],
            ],
        ],
    );
};
export const talkToJoshua = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    await dialogue(
        [player, { npc, key: 'joshua' }],
        [
            joshua => [Mood.neutral, `Yeah? What you want?`],
            options => [
                `Um... nothing really...`,
                [
                    player => [Mood.confused, `Um... nothing really...`],
                    joshua => [Mood.angry, `Quit bugging me then! I got me some fish to catch!`],
                ],
                `Can I fish here instead of you?`,
                [
                    player => [Mood.quiz, `Can I fish here instead of you?`],
                    joshua => [Mood.neutral, `Nuh uh dude. Less talk, more fishing!`],
                ],
                `Do you have any tips for me?`,
                [
                    player => [Mood.quiz, `Do you have any tips for me?`],
                    joshua => [
                        Mood.neutral,
                        `Dude! Why should I help you? You like, might beat me! I'm not giving away my secrets like that dude Grampa Jack does!`,
                    ],
                    whoIsJack,
                    joshua => [
                        Mood.neutral,
                        `Who's Grampa Jack ${player.appearance.gender === 0 ? 'he' : 'she'} says! He won this competition four years in a row! He lives in the house just outside the gate.`,
                    ],
                ],
            ],
        ],
    );
};

const CONTEST_QUESTION = `Are you entering the fishing competition?`;
const hints: DialogueTree = [
    player => [Mood.neutral, CONTEST_QUESTION],
    jack => [Mood.happy, `Ah... the Hemenster fishing competition...`],
    jack => [Mood.happy, `I know all about that... I won that four years straight! I'm too old for that lark now though...`],
    options => [
        `I don't suppose you could give me any hints?`,
        [
            player => [Mood.confused, `I don't suppose you could give me any hints?`],
            jack => [Mood.happy, `Well, you sometimes get these really big fish in the water just by the outflow pipes.`],
            jack => [Mood.neutral, `I think they're some kind of carp...`],
            jack => [Mood.happy, `Try to get a spot round there. The best sort of bait for them is red vine worms.`],
            jack => [
                Mood.happy,
                `I used to get those from McGrubor's wood, north of here. Just dig around in the red vines up there but be careful of the guard dogs.`,
            ],
            player => [Mood.confused, `There's this weird creepy guy who says he's not a vampire using that spot. He keeps winning too.`],
            jack => [
                Mood.happy,
                `Ahh well, I'm sure you'll find something to put him off. After all, there must be a kitchen around here with some garlic in it, perhaps in Seers Village or Ardougne. If he's pretending to be a vampire then he can pretend to be scared of garlic!`,
            ],
            player => [Mood.happy, `You're right! Thanks Jack!`],
        ],
        `That's less competition for me then.`,
        [
            player => [Mood.neutral, `That's less competition for me then.`],
            jack => [Mood.angry, `Why you young whippersnapper! If I was twenty years younger I'd show you something that's for sure!`],
        ],
    ],
];
/** Grandpa Jack is asked of the contest by whoever is in it, or has the pass. */
export const offersHints = (): void =>
    offerChoice('fishing-contest', [JACK], (player: Player, npc: Npc) => {
        const stage = stageOf(player);
        return stage === Stage.hasPass || competes(player)
            ? { label: CONTEST_QUESTION, chosen: () => dialogue([player, { npc, key: 'jack' }], hints) }
            : undefined;
    });
