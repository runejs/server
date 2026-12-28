import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, leadTo } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { Mood } from '@plugins/quests/mesanim';
import { Stage, setStage, stageOf, stateOf, update } from './stages';

/**
 * The sinister stranger, who has the best spot, by the pipes, until garlic drives him over to the willow. The one by the pipes and the one by the
 * willow are two NPCs, and each player sees the one that is where he is for them.
 */
export const STRANGER = 'rs:unnamed_226';
/** As whom he is seen and clicked, by varbit 2054: by the pipes, and gone from them. */
export const AS_SEEN = ['rs:sinister_stranger', 'rs:sinister_stranger:3678'];
const BY_WILLOW = new Position(2631, 3435, 0);
const MOST_TICKS_TO_WILLOW = 25;

/** Those for whom he is on his way: they see neither of the two, but one that walks. */
const watching = new WeakSet<Player>();

export const standsForSome = ({ npc }: { npc: Npc }): void => {
    const isByWillow = npc.initialPosition.equals(BY_WILLOW);
    // Of the one that walks nobody is asked: it is in its player's own instance
    npc.seenBy = player =>
        npc.instanceId === player.personalInstance.instanceId || (!watching.has(player) && stateOf(player).strangerGone === isByWillow);
};

/** Over to the willow he walks, for this player alone (RuneScape's transcript); whoever leaves meanwhile finds him there. */
const goesOver = async (player: Player): Promise<void> => {
    const from = activeWorld.findNpcsByKey(STRANGER, player.instance.instanceId).find(npc => npc.exists && npc.visibleTo(player));
    if (!from) {
        update(player, { strangerGone: true });
        return;
    }
    watching.add(player);
    update(player, { strangerGone: true });
    const walker = await activeWorld.spawnNpc(STRANGER, from.position.copy(), 'SOUTH', 0, player.personalInstance, { respawn: false });
    walker.pathfinding.walkTo(BY_WILLOW.copy(), { pathingSearchRadius: 16 });
    for (let tick = 0; tick < MOST_TICKS_TO_WILLOW && walker.exists && !player.hasLeft && !walker.position.equals(BY_WILLOW); tick++) {
        await activeWorld.ticks(1);
    }
    watching.delete(player);
    if (walker.exists) {
        walker.despawn();
    }
};

/** The garlic is in the pipe and the contest is on: he leaves his spot to the player. */
export const smellsGarlic = async (player: Player): Promise<void> => {
    const smelled = await dialogue(
        [player, { npc: AS_SEEN[0], key: 'stranger' }],
        [stranger => [Mood.angry, `Arrgh! WHAT is that GHASTLY smell??? I think I will move over here instead...`]],
    );
    if (!smelled || stageOf(player) !== Stage.fishesByWillow) {
        return;
    }
    void goesOver(player);
    setStage(player, Stage.fishesByPipes);
    await dialogue(
        [player, { npc: 'rs:bonzo', key: 'bonzo' }],
        [
            bonzo => [Mood.confused, `Hmm. You'd better go and take the area by the pipes then.`],
            text => `Your fishing competition spot is now beside the pipes.`,
        ],
    );
};

const isVampire: DialogueTree = [
    player => [Mood.confused, `You're a vampire aren't you?`],
    stranger => [
        Mood.angry,
        `Just because I can't stand ze smell ov garlic und I don't like bright sunlight doesn't necessarily mean I'm ein vampire!`,
    ],
];
const goodLuck: DialogueTree = [
    player => [Mood.neutral, `Well, good luck with the fishing.`],
    stranger => [Mood.angry, `Luck haz notsing to do vith it it is all in ze technique.`],
];
const likesFishing: DialogueTree = [
    player => [Mood.neutral, `So... you like fishing?`],
    stranger => [Mood.neutral, `My doctor told me to take up ein velaxing hobby. Vhen I am stressed I tend to get ein little..`],
    stranger => [Mood.angry, `..thirsty.`],
    options => [
        `You're a vampire aren't you?`,
        isVampire,
        `If you get thirsty you should drink something.`,
        [
            player => [Mood.neutral, `If you get thirsty you should drink something.`],
            stranger => [Mood.happy, `I tsink I may do zat soon...`],
        ],
        `Well, good luck with the fishing.`,
        goodLuck,
    ],
];
const isItNice: DialogueTree = [
    player => [Mood.neutral, `Is it nice there?`],
    stranger => [Mood.happy, `It is vonderful! Ze vomen are beautiful und ze nights are long!`],
    options => [
        `You're a vampire aren't you?`,
        isVampire,
        `So you like fishing?`,
        likesFishing,
        `Well, good luck with the fishing.`,
        goodLuck,
    ],
];
/** UNVERIFIED (MF-195): "vampire", Lost City's, where either game of today writes "vampyre". */
export const talkToStranger = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    await dialogue(
        [player, { npc, key: 'stranger' }],
        [
            stranger => [Mood.confused, `...`],
            options => [
                `...?`,
                [
                    player => [Mood.confused, `...?`],
                    stranger => [Mood.confused, `...`],
                    player => [Mood.confused, `.....?`],
                    stranger => [Mood.confused, `......`],
                ],
                `Who are you?`,
                [
                    player => [Mood.neutral, `Who are you?`],
                    stranger => [Mood.neutral, `My name iz Vlad. I come from far avay, vere the sun iz not so bright.`],
                    options => [
                        `You're a vampire aren't you?`,
                        isVampire,
                        `Is it nice there?`,
                        isItNice,
                        `So you like fishing?`,
                        likesFishing,
                    ],
                ],
                `So... you like fishing?`,
                [leadTo(() => likesFishing)],
            ],
        ],
    );
};

export const refusesHisSpot = (player: Player): Promise<boolean> =>
    dialogue(
        [player, { npc: AS_SEEN[0], key: 'stranger' }],
        [
            stranger => [Mood.angry, `I think you will find that is my spot.`],
            // By the pipes alone
            ...(stateOf(player).strangerGone
                ? []
                : ([
                      player => [Mood.confused, `Can't you go to another spot?`],
                      stranger => [Mood.angry, `I like this place. I like to savour the aroma coming from these pipes.`],
                  ] as DialogueTree)),
        ],
    );
