import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { Position } from '@engine/world/position';
import { statRandom } from '@engine/world/skill-util/stat-random';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { showStage, stageStillThere } from '@plugins/objects/staged-object';
import { evenIfTheyLeave } from '@plugins/player/even-if-they-leave';
import type { LandscapeObject } from '@runejs/filestore';
import { SURROUNDINGS, addFavour, cleanupOf, hideFavour, isAbout, keepVillage, mayHelp, showFavour } from './favour';
import { wieldedMachete } from './machetes';
import { surprise } from './surprises';

/**
 * The jungle round Tai Bwo Wannai, hacked down section by section, four to a bush. Every tick of it is recorded (OSRS, captures 1858 from
 * tick 17607 and 1102 from 15270): a go at it takes 16 ticks at level 10 and one less every ten levels, down to 8; the chips fly four
 * and two ticks before the blow that tells, which comes three before the end; a section cut pays its experience there and then, and its
 * spar and favour with the end. Each spar is one of a section (film, x5clnsQhwtA, 11 July 2009). The odds are the OSRS wiki's.
 *
 * With every blow, up to seven, a surprise grows likelier by one in 101 a tick, and starts from nothing after one (Mod Ash, 5 August 2020
 * and 13 April 2021).
 *
 * UNVERIFIED (CW-99): the line for too low a level, Woodcutting's own for the jungle further south. A film or a recording would settle it.
 */
interface Jungle {
    stages: number[];
    stump: number;
    level: number;
    xp: number;
    favour: number;
    spar: string;
    odds: [low: number, high: number];
}
const jungle = (first: number, more: Omit<Jungle, 'stages' | 'stump'>): Jungle => ({
    stages: [0, 1, 2, 3].map(stage => first + stage),
    stump: first + 4,
    ...more,
});
const JUNGLES: Jungle[] = [
    jungle(9010, { level: 10, xp: 32, favour: 3, spar: 'rs:thatch_spar_light', odds: [49, 169] }),
    jungle(9015, { level: 20, xp: 55, favour: 5, spar: 'rs:thatch_spar_med', odds: [34, 85] }),
    jungle(9020, { level: 35, xp: 80, favour: 10, spar: 'rs:thatch_spar_dense', odds: [16, 44] }),
];
const FAILED_XP = 0.5;
/** Recorded twenty times: how long the stump of a last blow stands before the bush is whole again (OSRS, 1858 from t17772; 1102 t15379). */
export const GROWS_BACK = 149;

const Seq = { HACK: 2382, STALL: 2383, CUT: 2387, FAILED: 2388, SHAKES: 2380 };
const CHIPPINGS = 427;

const LONGEST = 17;
const SHORTEST = 8;
const AFTER_THE_BLOW = 3;
export const goTicks = (level: number): number => Math.max(SHORTEST, LONGEST - Math.floor(level / 10));

const MOST_LIKELY = 7;
const OUT_OF = 101;
const likelihood = new WeakMap<Player, number>();

const nextTick = async (player: Player, ticks = 1): Promise<boolean> => {
    try {
        await player.tickQueue.requestTicks({ ticks, type: QueueType.WEAK });
        return true;
    } catch {
        return false;
    }
};

const mayHack = (player: Player, { level }: Jungle): boolean => {
    if (!mayHelp(player)) {
        void dialogue(
            [player],
            [text => 'Perhaps you should check with the local villagers before you start hacking away at the local vegetation?'],
        );
        return false;
    }
    if (!wieldedMachete(player)) {
        player.sendMessage('You need to be holding a machete to cut away this jungle.');
        return false;
    }
    if (player.skills.getLevel('woodcutting') < level) {
        player.sendMessage(`You need a Woodcutting level of ${level} to cut through this jungle.`);
        return false;
    }
    if (player.inventory.isFull()) {
        player.sendMessage('You have no space in your inventory for any further thatching spars.');
        return false;
    }
    return true;
};

const chips = (player: Player, { x, y, level }: LandscapeObject): void => {
    player.instance.playGraphic(new Position(x, y, level), CHIPPINGS);
    player.playSound('rs:sound/chippings');
};

const cutSection = (player: Player, bush: LandscapeObject, kind: Jungle): LandscapeObject => {
    const next = bush.objectId + 1;
    player.playAnimation({ id: Seq.CUT, delay: 30 });
    player.playSound('rs:sound/vegetation_shake');
    player.playSound('rs:sound/vegetation_sucess');
    void showStage(player.instance, bush, next, GROWS_BACK);
    player.skills.addExp('woodcutting', kind.xp);
    cleanupOf(player).cut = true;
    return { ...bush, objectId: next } as LandscapeObject;
};

const hack = async (player: Player, object: LandscapeObject, kind: Jungle): Promise<void> => {
    let bush = object;
    while (bush.objectId !== kind.stump) {
        const machete = wieldedMachete(player);
        if (!machete || !mayHack(player, kind) || !stageStillThere(player.instance, bush)) {
            return;
        }
        showFavour(player);
        const level = player.skills.getLevel('woodcutting');
        const blow = goTicks(level) - AFTER_THE_BLOW;
        for (let tick = 0; tick < blow; tick++) {
            player.playAnimation(Seq.HACK);
            if (tick === 0) {
                player.playSound('rs:sound/machete_slash', 1, 30);
            }
            if (tick === blow - 4 || tick === blow - 2) {
                chips(player, bush);
            }
            if (tick > 0 && randomBetween(1, OUT_OF) <= (likelihood.get(player) ?? 0)) {
                likelihood.delete(player);
                player.playAnimation(Seq.STALL);
                if (await nextTick(player)) {
                    player.instance.animateGameObject(bush, Seq.SHAKES);
                    chips(player, bush);
                    await surprise(player, bush);
                }
                return;
            }
            if (!(await nextTick(player)) || !stageStillThere(player.instance, bush)) {
                player.stopAnimation();
                return;
            }
        }
        likelihood.set(player, Math.min(MOST_LIKELY, (likelihood.get(player) ?? 0) + 1));
        const [low, high] = kind.odds;
        const cut = statRandom(level, low + machete.better, high + machete.better);
        if (cut) {
            bush = cutSection(player, bush, kind);
        } else {
            player.playAnimation({ id: Seq.FAILED, delay: 30 });
            player.playSound('rs:sound/machete_fail');
            player.skills.addExp('woodcutting', FAILED_XP);
        }
        // Theirs, whether or not they have turned to something else meanwhile, or left
        const earned = evenIfTheyLeave(player, () => {
            if (cut) {
                giveOrDrop(player, { itemId: gameId(kind.spar), amount: 1 });
                addFavour(player, kind.favour);
            }
        });
        const stayed = await nextTick(player, AFTER_THE_BLOW);
        earned();
        if (!stayed) {
            return;
        }
    }
    player.sendMessage('This jungle has been cut back to the ground.');
};

const start = ({ player, object }: ObjectInteractionAction | ItemOnObjectAction): void => {
    const kind = JUNGLES.find(({ stages }) => stages.includes(object.objectId));
    if (kind && mayHack(player, kind)) {
        void hack(player, object, kind);
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:tai_bwo_cleanup_jungle',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: JUNGLES.flatMap(({ stages }) => stages).map(id => `rs:object/${id}`),
            options: 'hack',
            walkTo: true,
            handler: start,
        },
        {
            type: 'area_leave',
            areas: SURROUNDINGS,
            handler: ({ player }) => hideFavour(player),
        },
        {
            type: 'player_init',
            handler: ({ player }) => {
                void keepVillage(player);
                if (isAbout(player) && cleanupOf(player).points > 0) {
                    showFavour(player);
                }
            },
        },
    ],
};

export default plugin;
