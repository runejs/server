import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findItem, findObject, itemMap } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { prayAtAltar } from '@plugins/combat/prayer/prayers';
import { takeItems } from '@plugins/travel/fare';
import type { LandscapeObject } from '@runejs/filestore';
import { type Home, homeOf } from './home';
import { type Piece, looksOf, piecesOf } from './rooms';

/**
 * A house's chapel: its altar, prayed at as any other, and bones offered on it, for more the better it is and with the incense burners lit (Jagex's
 * manual, article 2569, 2 November 2006); and its instruments.
 *
 * "Any incense burners will give the same bonuses. Candles and torches do NOT give any bonus. ... Use a Marrentill on each burner to light it, while a
 * tinderbox is in your inventory. The burners will stay lit for two minutes, or until you leave your house" (the RuneScape wiki's Prayer, 25 May 2007,
 * which has the three lines too).
 *
 * UNVERIFIED (MF-135): that a lesser burner gives as much as the best: the manual says there is "a difference", and not how much, and the wiki of
 * January 2007 repeats it. Bones offered with oak burners lit on film of 2006-07 would settle it.
 */
const PRAY = 645;

/** Per cent of a bone's experience, by the altar, and what each lit burner adds. */
const WORTH = [100, 110, 125, 150, 175, 200, 250];
const A_BURNER = 50;
const altars = new Map(piecesOf('chapel', 'altar').flatMap((piece, place) => looksOf(piece).map(id => [id, WORTH[place]] as const)));
const ACCEPTED = [
    'The gods accept your offering.',
    'The gods are pleased with your offering.',
    'The gods are very pleased with your offering.',
];

/** human_bone_sacrifice (OSRS, 4,594 times), poh_bone_sacrifice and poh_offer_bones, which nobody else hears. */
const Offer = { animation: 3705, graphic: 624, sound: 'rs:sound/poh_offer_bones' };
/**
 * UNVERIFIED (MF-135): that the player goes on until the bones are gone, one every five ticks: 2009scape's. A film of 2006-07 of
 * several offered would settle them.
 */
const OFFER_TICKS = 5;

const lamps = piecesOf('chapel', 'lamps');
const isBurner = ({ key }: Piece): boolean => key.endsWith('burners');
const burning = new Set(lamps.filter(isBurner).map(({ lit }) => lit));

/** How many burners are lit in the room an altar is in. */
const burnersLit = (home: Home, altar: LandscapeObject): number => {
    const room = home.roomOf(altar);
    return room ? home.hotspotsIn(room).filter(hotspot => burning.has(home.standingOn(hotspot)?.objectId)).length : 0;
};

export const offeringXp = (bones: number, altar: number, lit: number): number => (bones * (altar + A_BURNER * lit)) / 100;

/** The tile of an object that is nearest to somebody. */
const nearestTile = ({ objectId, x, y, level, orientation }: LandscapeObject, to: Position): Position => {
    const { sizeX, sizeY } = findObject(objectId)?.rendering ?? {};
    const [width, depth] = orientation & 1 ? [sizeY || 1, sizeX || 1] : [sizeX || 1, sizeY || 1];
    const within = (value: number, from: number, length: number): number => Math.min(Math.max(value, from), from + length - 1);
    return new Position(within(to.x, x, width), within(to.y, y, depth), level);
};

/** None before the server's config is loaded, as where a test reads the plugins alone. */
const bones = Object.values(itemMap ?? {}).filter(({ metadata }) => metadata?.prayerBuryXp);

const offer: itemOnObjectActionHandler = async ({ player, object, item }) => {
    const home = homeOf(player);
    const buried = findItem(item.itemId)?.metadata?.prayerBuryXp as number | undefined;
    if (!home || !buried || player.delayManager.isDelayed()) {
        return;
    }
    const here = player.position.copy();
    const onAltar = nearestTile(object, here);
    // Another click, a step or a blow ends it, as it does any work
    const stillAtIt = (): boolean => homeOf(player) === home && player.position.equals(here) && player.inventory.has(item.itemId);
    while (stillAtIt()) {
        const lit = burnersLit(home, object);
        takeItems(player, item.itemId, 1);
        player.skills.addExp('prayer', offeringXp(buried, altars.get(object.objectId)!, lit));
        player.playAnimation(Offer.animation);
        player.playSound(Offer.sound);
        player.instance.playGraphic(onAltar, Offer.graphic);
        player.sendMessage(ACCEPTED[Math.min(lit, ACCEPTED.length - 1)]);
        try {
            await player.tickQueue.requestTicks({ ticks: OFFER_TICKS, type: QueueType.WEAK });
        } catch {
            return;
        }
    }
};

/** Two minutes. */
const BURNS_TICKS = 200;
/** human_light_torch. */
const LIGHT = 3687;
const Kindling = { tinderbox: 'rs:tinderbox', herb: 'rs:marrentill' };
const holds = (player: Player, key: string): boolean => player.inventory.has(gameId(key));

/**
 * "You burn some marrentill in the incense burner." is recorded (OSRS 86 t1571 and 55 times more).
 *
 * UNVERIFIED (MF-135): the other lines are 2009scape's, but that for a torch or a candle, which is ours: that those take a tinderbox alone is by their being
 * no burners. A film of 2006-07 of each lit would settle them.
 */
const light: objectInteractionActionHandler = async ({ player, object }) => {
    const home = homeOf(player);
    const lamp = lamps.find(({ objects }) => objects.includes(object.objectId));
    if (!home || !lamp || player.delayManager.isDelayed()) {
        return;
    }
    const incense = isBurner(lamp);
    if (!holds(player, Kindling.tinderbox) || (incense && !holds(player, Kindling.herb))) {
        const lacking = incense
            ? `You'll need a tinderbox and a clean marrentill herb in order to light the burner.`
            : `You'll need a tinderbox in order to light that.`;
        await dialogue([player], [text => lacking]);
        return;
    }
    if (incense) {
        takeItems(player, gameId(Kindling.herb), 1);
        player.sendMessage('You burn some marrentill in the incense burner.');
        // OSRS, rsprox 572 ticks 1600 to 1604, 34 of them; a torch and a candle nobody recorded
        player.playSound('rs:sound/fire_crackling_med');
    }
    player.playAnimation(LIGHT);
    const lit = home.swap(object, lamp.lit!);
    void schedule(BURNS_TICKS).then(() => {
        // Not one that was taken away meanwhile, or lit again
        if (home.standingOn(lit) === lit) {
            home.swap(lit, object.objectId);
        }
    });
};

/**
 * human_use_windchimes for what hangs, human_use_chapel_organ, and the cache's sounds of their names.
 *
 * UNVERIFIED (MF-135): which movement and sound the bells have. A film of 2006-07 of them played, with its sound, would settle it.
 * A house's organ plays "Happy Organ" (the OSRS wiki: "when using the Church organ in a player-owned house", 31 May 2006); the world's organs the church pieces, by
 * Lost City 377. Three jingles of our cache are written for a church organ, 72 to 74, a happy, a moody and a spooky one: 72 is the one in major.
 *
 * UNVERIFIED (MT-91): that "Happy Organ" is 72. It rests on the notes alone, nobody recorded a house's organ.
 */
const HAPPY_ORGAN = 'rs:jingle_72';
const INSTRUMENTS: { animation: number; sound?: string; music?: (player: Player) => void }[] = [
    { animation: 3674, sound: 'rs:sound/windchimes_work' },
    { animation: 3674, sound: 'rs:sound/bell_peal' },
    { animation: 3675, music: player => player.music.jingle(HAPPY_ORGAN) },
];
const instruments = new Map(piecesOf('chapel', 'musical').map(({ objects }, place) => [objects[0], INSTRUMENTS[place]]));
const play: objectInteractionActionHandler = ({ player, object }) => {
    const { animation, sound, music } = instruments.get(object.objectId)!;
    player.playAnimation(animation);
    if (sound) {
        player.playSound(sound);
    }
    music?.(player);
};

export default {
    pluginId: 'rs:house_chapel',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: [...altars.keys()],
            options: 'pray',
            walkTo: true,
            handler: ({ player }) => prayAtAltar(player, PRAY),
        },
        { type: 'item_on_object', objectIds: [...altars.keys()], itemIds: bones.map(({ key }) => key), walkTo: true, handler: offer },
        { type: 'object_interaction', objectIds: lamps.flatMap(({ objects }) => objects), options: 'light', walkTo: true, handler: light },
        { type: 'object_interaction', objectIds: [...instruments.keys()], options: 'play', walkTo: true, handler: play },
    ],
} satisfies ContentPlugin;
