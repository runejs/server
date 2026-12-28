import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import type { WorldItem } from '@engine/world/items/world-item';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { schedule } from '@engine/world/task';
import { beatenBy, isDying } from '@plugins/combat/core/combat-state';
import { freeTileAround } from '@plugins/combat/core/squares';
import { turnOn } from '@plugins/combat/core/turn-on';
import { waitsThere } from '@plugins/quests/waits-there';
import { isInTomb, queenComes } from './queen';
import { Item, Stage, goesFrom, hasBeaten, hasOne, isDone, notes, notesOf, says, stageOf } from './stages';

/**
 * Nazastarool, who keeps Rashiliyia's remains in three forms, one after another: nazastarool.rs2. Whom one has beaten stays beaten, over a death
 * too, until the remains are taken (tip.it, 9 October 2006). The last to strike him has beaten him.
 *
 * UNVERIFIED (CB-130): how he fights. Nobody has filmed or recorded him: his numbers are Lost City's and today's wiki's, which agree. A film settles it.
 */
interface Form {
    key: string;
    comesWithin: number;
    comes: string;
    threatens: string;
    /** As he falls. */
    falls: string;
}
const FORMS: Record<number, Form> = {
    1: {
        key: 'rs:nazastarool',
        comesWithin: 1,
        comes: `Who dares disturb Rashiliyia's rest?`,
        threatens: 'I am Nazastarool! Prepare to die!',
        falls: `You defeat Nazastarool and the corpse falls to the ground. The bones start to move again and soon they reform into a grisly giant skeleton.`,
    },
    2: {
        key: 'rs:nazastarool:508',
        comesWithin: 2,
        comes: 'Quake in fear, for I am reborn!',
        threatens: 'Your death will be swift.',
        falls: `You defeat Nazastarool and the skeleton falls to the ground. An ethereal form starts taking shape above the bones and you soon face the vengeful ghost of Nazastarool.`,
    },
    3: {
        key: 'rs:nazastarool:509',
        comesWithin: 2,
        comes: 'Nazastarool returns with vengeance!',
        threatens: 'Soon you will serve Rashiliyia.',
        falls: `You hear a disembodied voice fading away into the distance,\n'May you perish in the fires of Zamorak's furnace!\nRashiliyia's curse is upon you!'`,
    },
};
export const NAZASTAROOL = Object.values(FORMS).map(({ key }) => key);
const LAST = 3;
const STAYS = standsFor(500);
/** The side of the square in which one who stands is still awake: five tiles every way. */
const STILL_AWAKE_WITHIN = 11;

/** For whom each of them has come. */
const comeFor = new WeakMap<Npc, Player>();

const goesInTime = async (foe: Npc): Promise<void> => {
    await schedule(STAYS);
    if (foe.exists && !isDying(foe)) {
        foe.despawn();
    }
};
const cries = (foe: Npc, player: Player, words: string): void => {
    foe.say(words);
    player.sendMessage(`Nazastarool: ${words}`);
};

/** The next of them, to whoever has not her remains already and is still in the tomb. */
const rises = async (player: Player): Promise<void> => {
    const number = [1, 2, 3].find(form => !hasBeaten(player, form));
    if (!number || !isInTomb(player) || hasOne(player, Item.remains)) {
        return;
    }
    const form = FORMS[number];
    const at = freeTileAround(player, player.position, 1, form.comesWithin) ?? player.position.copy();
    const foe = await activeWorld.spawnNpc(form.key, at, 'SOUTH', 0, player.instance, { respawn: false });
    comeFor.set(foe, player);
    const forget = player.onLeave(() => {
        if (foe.exists) {
            foe.despawn();
        }
    });
    foe.onLeave(forget);
    void goesInTime(foe);
    foe.face(player);
    cries(foe, player, form.comes);
    await schedule(2);
    if (foe.exists && isInTomb(player)) {
        cries(foe, player, form.threatens);
        turnOn(foe, player);
    }
};

const ON_THE_DOLMEN = new Position(2893, 9487, 0);
const REMAINS_LIE_FOR = 200;
const remainsAppear = async (player: Player): Promise<void> => {
    player.instance.spawnWorldItem({ itemId: gameId(Item.remains), amount: 1 }, ON_THE_DOLMEN.copy(), { expires: REMAINS_LIE_FOR });
    player.sendMessage('You see something appear on the dolmen.');
    player.sendMessage(`Nazastarool: May you perish in the fires of Zamorak's furnace! Rashiliyia's`);
    player.sendMessage('Nazastarool: curse is upon you!');
    await says(player, FORMS[LAST].falls);
    if (player.inWorld) {
        await says(player, `You see something appear on the dolmen.`);
    }
};

const isBeaten = async (player: Player, number: number): Promise<void> => {
    notes(player, { beaten: [...(notesOf(player).beaten ?? []), number] });
    if (number === LAST) {
        await remainsAppear(player);
        return;
    }
    await says(player, FORMS[number].falls);
    await rises(player);
};
export const nazastaroolFalls: npcDeathActionHandler = ({ npc }) => {
    const beater = beatenBy(npc, null);
    const number = Number(Object.keys(FORMS).find(each => FORMS[Number(each)].key === npc.key));
    if (beater && isPlayer(beater) && stageOf(beater) >= Stage.unlockedTomb && !isDone(beater) && !hasBeaten(beater, number)) {
        void isBeaten(beater, number);
    }
};

// The dolmen

const SHAKE = [0, 10, 0, 0] as const;
const SHAKES_FOR = 10;
const groundShakes = async (player: Player): Promise<void> => {
    player.outgoingPackets.shakeCamera(...SHAKE);
    await schedule(SHAKES_FOR);
    if (player.inWorld) {
        player.outgoingPackets.resetCamera();
    }
};
/** Off the two sides on which he is about to stand. */
const stepsBack = (player: Player): void => {
    const { x, y, level } = player.position;
    if (x === ON_THE_DOLMEN.x) {
        player.teleport(new Position(x - 1, y, level));
    } else if (y === ON_THE_DOLMEN.y + 1) {
        player.teleport(new Position(x, y - 1, level));
    }
};

/** The remains are had: he may be woken again by whoever loses them. */
const hasRemains = (player: Player): void => {
    goesFrom(player, Stage.unlockedTomb, Stage.hasRemains);
    notes(player, { beaten: [] });
};

const NOTHING_NEW = 'You find nothing new on the dolmen.';
/** What was laid at the feet of whoever had no room for it. */
const atTheirFeet = new WeakMap<Player, WorldItem>();
/** Into the pack, or once to the feet of who has no room: they are had when they are taken up from there. */
const findsRemains = (player: Player): boolean => {
    const remains = { itemId: gameId(Item.remains), amount: 1 };
    if (player.giveItem(remains)) {
        hasRemains(player);
        return true;
    }
    const lies = atTheirFeet.get(player);
    if (lies && !lies.removed) {
        return false;
    }
    atTheirFeet.set(player, player.instance.spawnWorldItem(remains, player.position.copy(), { owner: player, expires: REMAINS_LIE_FOR }));
    return true;
};

export const searchesHerDolmen: objectInteractionActionHandler = async ({ player }) => {
    void queenComes(player);
    if (isDone(player)) {
        player.sendMessage('You have already completed this quest.');
        if (await waitsThere(player, 0)) {
            player.sendMessage(`Rashiliyia's remains have been put to rest.`);
        }
        return;
    }
    if (hasOne(player, Item.remains)) {
        player.sendMessage(NOTHING_NEW);
        return;
    }
    if (hasBeaten(player, LAST)) {
        if (!findsRemains(player)) {
            player.sendMessage(NOTHING_NEW);
            return;
        }
        await dialogue(
            [player],
            [
                item => [Item.remains, `You search the dolmen... And find the mumified remains of a human female.`],
                item => [Item.remains, `You carefully place the remains in your inventory.`],
            ],
        );
        return;
    }
    const about = activeWorld.findNearbyNpcs(player.position, STILL_AWAKE_WITHIN, player.instance.instanceId);
    if (about.some(npc => comeFor.get(npc) === player)) {
        player.sendMessage('The dolmen remains silent.');
        return;
    }
    void groundShakes(player);
    await says(
        player,
        `You touch the dolmen, and the ground starts to shake. You hear an unearthly voice booming and you step away from the dolmen in anticipation.`,
    );
    if (!isInTomb(player)) {
        return;
    }
    stepsBack(player);
    await player.delayManager.scriptDelay(randomBetween(4, 7)).catch(() => undefined);
    await rises(player);
};

const TRICK_OF_THE_LIGHT = 'The object must have been a trick of the light...';
/** Lies there for whoever has won it alone; to the rest it is nothing. */
export const refusesRemains = (player: Player, itemId: number, worldItem: WorldItem): string[] | undefined => {
    if (itemId !== gameId(Item.remains)) {
        return undefined;
    }
    if (isDone(player) || hasOne(player, Item.remains) || !hasBeaten(player, LAST)) {
        worldItem.instance.despawnWorldItem(worldItem);
        return [TRICK_OF_THE_LIGHT];
    }
    worldItem.onTaken = taker => {
        hasRemains(taker);
        void dialogue(
            [taker],
            [
                item => [
                    Item.remains,
                    `You take the mummified remains of a human female.\nYou feel certain that these are Rashiliyia's remains.\nYou carefully place the remains in your inventory.`,
                ],
            ],
        );
    };
    return undefined;
};
