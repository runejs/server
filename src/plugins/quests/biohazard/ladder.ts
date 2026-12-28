import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { schedule } from '@engine/world/task';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { onObstacle } from '@plugins/skills/agility/obstacles';
import { Stage, goesFrom, isBetween, stageOf } from './stages';

/** Omart and Kilron, one each side of the wall of West Ardougne, and their rope ladder. Lost City's omart.rs2 and kilron.rs2. */

const WALL = 2066;
const LADDER = 2065;
const PIECES = [new Position(2557, 3267, 0), new Position(2558, 3267, 0)];
const LADDER_TICKS = standsFor(5);
const WEST_SIDE = new Position(2556, 3267, 0);
const EAST_SIDE = new Position(2559, 3267, 0);

/** The instances where it hangs, so that a second climber does not throw it over the first. */
const hanging = new Set<string>();
const throwsOver = async (player: Player): Promise<void> => {
    const { instance } = player;
    if (hanging.has(instance.instanceId)) {
        return;
    }
    hanging.add(instance.instanceId);
    const walls = PIECES.flatMap(at => activeWorld.findObjectAtLocation(player, WALL, at).object ?? []);
    const ladders = walls.map(wall => ({ ...wall, objectId: LADDER }));
    walls.forEach(wall => instance.hideGameObject(wall));
    ladders.forEach(ladder => instance.spawnGameObject(ladder));
    await schedule(LADDER_TICKS);
    ladders.forEach(ladder => instance.despawnGameObject(ladder));
    walls.forEach(wall => instance.showGameObject(wall));
    hanging.delete(instance.instanceId);
};

const climbs = (player: Player, to: Position): Promise<void> =>
    onObstacle(player, async () => {
        player.sendMessage('You climb up the rope ladder...');
        void throwsOver(player);
        if (!(await waitsThere(player, 3))) {
            return;
        }
        goesFrom(player, Stage.freedPigeons, Stage.overTheWall);
        player.teleport(to.copy());
        player.sendMessage('and drop down on the other side.');
    });

const LETS_DO_IT = `Ok, lets do it.`;
const BACK_SOON = `I'll be back soon.`;
const askedToGo = (goes: () => void): DialogueTree => [
    options => [
        LETS_DO_IT,
        [player => [Mood.neutral, LETS_DO_IT], execute(goes)],
        BACK_SOON,
        [
            player => [Mood.neutral, BACK_SOON],
            omart => [Mood.neutral, `Don't take too long, those mourners will soon be rid of those birds.`],
        ],
    ],
];

const MUST_DISTRACT: DialogueTree = [
    player => [Mood.neutral, `Omart, Jerico said you might be able to help me.`],
    omart => [
        Mood.neutral,
        `He informed me of your problem traveller. I would be glad to help, I have a rope ladder and my associate, Kilron, is waiting on the other side.`,
    ],
    player => [Mood.happy, `Good stuff.`],
    omart => [
        Mood.sad,
        `Unfortunately we can't risk it with the watch tower so close. So first we need to distract the guards in the tower.`,
    ],
    player => [Mood.quiz, `How?`],
    omart => [Mood.neutral, `Try asking Jerico, if he's not too busy with his pigeons. I'll be waiting here for you.`],
];

/** UNVERIFIED (CB-121): the ticks before and after "Kilron!", six and four, which Lost City writes with a question mark. A film would settle them. */
const callsKilron = async (player: Player, speakers: Parameters<typeof dialogue>[0], goes: () => void): Promise<void> => {
    if (
        !(await dialogue(speakers, [
            omart => [
                Mood.happy,
                `Well done, the guards are having real trouble with those birds. You must go now traveller, it's your only chance.`,
            ],
        ]))
    ) {
        return;
    }
    player.sendMessage('Omart calls to his associate.');
    if (!(await waitsThere(player, 5)) || !(await dialogue(speakers, [omart => [Mood.neutral, `Kilron!`]]))) {
        return;
    }
    player.sendMessage('He throws one end of the rope ladder over the wall.');
    if (await waitsThere(player, 3)) {
        await dialogue(speakers, [omart => [Mood.neutral, `You must go now traveller.`], ...askedToGo(goes)]);
    }
};

export const talkToOmart: npcInteractionActionHandler = async ({ player, npc }) => {
    const speakers = [player, { npc, key: 'omart' }];
    const stage = stageOf(player);
    let isGoing = false;
    const goes = () => {
        isGoing = true;
    };
    if (stage <= Stage.started) {
        await dialogue(speakers, [
            player => [Mood.happy, `Hello there.`],
            omart => [Mood.happy, `Hello.`],
            player => [Mood.quiz, `How are you?`],
            omart => [Mood.neutral, `Fine thanks.`],
        ]);
    } else if (stage <= Stage.threwFeed) {
        await dialogue(speakers, MUST_DISTRACT);
    } else if (stage === Stage.freedPigeons) {
        await callsKilron(player, speakers, goes);
    } else if (isBetween(player, Stage.overTheWall, Stage.hasDistillator)) {
        await dialogue(speakers, [
            player => [Mood.happy, `Hello Omart.`],
            omart => [Mood.happy, `Hello traveller. The guards are still distracted if you wish to cross the wall.`],
            ...askedToGo(goes),
        ]);
    } else {
        await dialogue(speakers, [
            player => [Mood.happy, `Hello Omart.`],
            omart => [
                Mood.neutral,
                `Hello adventurer. I'm afraid it's too risky to use the ladder again, but I believe that Edmond's working on another tunnel.`,
            ],
        ]);
    }
    if (isGoing && player.inWorld) {
        await climbs(player, WEST_SIDE);
    }
};

const NOT_YET = `Not yet Kilron.`;
const YES = `Yes I do.`;
/** He helps back over whoever has once come by the ladder, at any time after. */
export const talkToKilron: npcInteractionActionHandler = async ({ player, npc }) => {
    let isGoing = false;
    await dialogue(
        [player, { npc, key: 'kilron' }],
        stageOf(player) < Stage.overTheWall
            ? [
                  player => [Mood.happy, `Hello there.`],
                  kilron => [Mood.happy, `Hello.`],
                  player => [Mood.quiz, `How are you?`],
                  kilron => [Mood.neutral, `Busy.`],
              ]
            : [
                  player => [Mood.happy, `Hello Kilron.`],
                  kilron => [Mood.neutral, `Hello traveller. Do you need to go back over?`],
                  options => [
                      NOT_YET,
                      [player => [Mood.neutral, NOT_YET], kilron => [Mood.neutral, `Okay, just give me the word.`]],
                      YES,
                      [
                          player => [Mood.neutral, YES],
                          kilron => [Mood.shifty, `Okay, quickly now!`],
                          execute(() => {
                              isGoing = true;
                          }),
                      ],
                  ],
              ],
    );
    if (isGoing && player.inWorld) {
        await climbs(player, EAST_SIDE);
    }
};
