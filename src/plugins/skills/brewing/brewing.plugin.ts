import type { itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { setVarbit } from '@engine/util/varbits';
import type { Player } from '@engine/world/actor/player/player';
import { farmOf, rolls, swaps, swings, takes, whenTimePasses } from '@plugins/skills/farming/acts';
import {
    BARREL_HOLDS,
    CIDER,
    type Vat,
    breweries,
    breweryAt,
    brews,
    brewsOn,
    draws,
    ferments,
    looksOfBarrel,
    looksOfVat,
    runsOut,
} from './brewery';

/**
 * Brewing, in the breweries of Keldagrim and Port Phasmatys (Jagex's manual, 1850, 2 November 2006): a vat is filled, the valve lets the brew
 * into the barrel, and glasses or calquat kegs of four pints are drawn from that. Malt is made on a range, mush in the apple barrel, and a
 * keg with a knife.
 *
 * The sequences and sounds are those the cache has for it, by Jagex's names.
 *
 * UNVERIFIED (MR-88): every line said here, the ticks, and that the experience comes as a good brew runs into the barrel. Nobody brews in any
 * recording. A film of anyone who does would settle them.
 */
const VATS = breweries.map(({ vat }) => vat);
const BARRELS = breweries.map(({ barrel }) => barrel);
const VALVES = breweries.map(({ valve }) => valve);
const APPLE_BARREL = 'rs:object/7403';

const Seq = { SPRINKLES: 2295, POURS: 2283, TURNS_VALVE: 2286, FILLS_GLASS: 2285, FILLS_KEG: 2284, SCOOPS: 2290, CRUSHES: 2306 };
const APPLES_CRUSHED = { id: 414, height: 0, delay: 0 };

const WATER = 'rs:bucket_of_water';
const MALT = 'rs:barley_malt';
const YEAST = 'rs:ale_yeast';
/** Honest Jimmy's, for those who have been at the Trouble Brewing. */
const STUFF = 'rs:the_stuff';
const MUSH = 'rs:apple_mush';
const BUCKET = 'rs:bucket';
const GLASS = 'rs:beer_glass';
const KEG = 'rs:calquat_keg';
const KEG_HOLDS = 4;
const APPLE = 'rs:cooking_apple';
const APPLES = 4;
const BUCKETS = 2;

const shows = (player: Player, vat: string): void => {
    const { vatVarbit, barrelVarbit } = breweries.find(each => each.vat === vat)!;
    const brewery = breweryAt(farmOf(player), vat);
    setVarbit(player, vatVarbit, looksOfVat(brewery.vat));
    setVarbit(player, barrelVarbit, looksOfBarrel(brewery.barrel));
};

/** The vat of the brewery that an object of it stands in. */
const vatOf = (objectId: number): string => {
    const object = `rs:object/${objectId}`;
    return breweries.find(({ vat, barrel, valve }) => [vat, barrel, valve].includes(object))!.vat;
};

const holds = (player: Player, item: string): number => player.inventory.amount(gameId(item));

/** Takes so many of a thing, and leaves what it was in. */
const usesUp = (player: Player, item: string, amount: number, leaves?: string): void => {
    for (let used = 0; used < amount; used++) {
        if (leaves) {
            swaps(player, item, leaves);
        } else {
            player.removeFirstItem(item);
        }
    }
};

interface Adding {
    amount: number;
    leaves?: string;
    sound: string;
    animation: number;
    level?: number;
    /** What the vat is to hold before it. */
    into: (vat: Vat | undefined) => boolean;
    makes: (player: Player, object: string) => void;
    /** What is said once it is in, with what the thing is called. */
    says: string | ((name: string) => string);
}

const becomes =
    (vat: Vat) =>
    (player: Player, object: string): void => {
        breweryAt(farmOf(player), object).vat = vat;
    };

const mainIngredients = brews.map(({ ingredient, amount, level }, brew): [string, Adding] => {
    const isCider = brew === CIDER;
    return [
        ingredient,
        {
            amount,
            level,
            leaves: isCider ? BUCKET : undefined,
            // UNVERIFIED (MT-64), heard in no recording and on no film: farming_emptybarrel, farming_fill, farming_pourpint,
            // farming_scoop, farming_sprinkle, farming_valve, fill_vat by Jagex's name for the sound alone.
            sound: isCider ? 'farming_fill' : 'farming_sprinkle',
            animation: isCider ? Seq.POURS : Seq.SPRINKLES,
            into: vat => (isCider ? vat === undefined : vat?.step === 'malt'),
            makes: (player, object) => becomes({ ...breweryAt(farmOf(player), object).vat, step: 'hops', brew })(player, object),
            says: name => `You add the ${name} to the vat.`,
        },
    ];
});

/** What goes into a vat, each after the one before it. */
const ADDINGS = new Map<string, Adding>([
    [
        WATER,
        {
            amount: BUCKETS,
            leaves: BUCKET,
            sound: 'fill_vat',
            animation: Seq.POURS,
            into: vat => vat === undefined,
            makes: becomes({ step: 'water' }),
            says: 'You pour two buckets of water into the vat.',
        },
    ],
    [
        MALT,
        {
            amount: BUCKETS,
            sound: 'farming_sprinkle',
            animation: Seq.SPRINKLES,
            into: vat => vat?.step === 'water',
            makes: becomes({ step: 'malt' }),
            says: 'You add the barley malt to the vat.',
        },
    ],
    [
        STUFF,
        {
            amount: 1,
            sound: 'farming_sprinkle',
            animation: Seq.SPRINKLES,
            into: vat => vat?.step === 'malt' && !vat.hasStuff,
            makes: becomes({ step: 'malt', hasStuff: true }),
            says: 'You add the stuff to the vat.',
        },
    ],
    ...mainIngredients,
    [
        YEAST,
        {
            amount: 1,
            leaves: 'rs:pot',
            sound: 'farming_sprinkle',
            animation: Seq.SPRINKLES,
            into: vat => vat?.step === 'hops',
            makes: (player, object) => ferments(farmOf(player), object, Date.now()),
            says: 'You add a pot of ale yeast to the vat. It begins to ferment.',
        },
    ],
]);

const adds: itemOnObjectActionHandler = async ({ player, object, item }) => {
    const vat = vatOf(object.objectId);
    const key = findItem(item.itemId)!.key;
    const { amount, leaves, sound, animation, level = 1, into, makes, says } = ADDINGS.get(key)!;
    const name = findItem(item.itemId)!.name.toLowerCase();
    const mayGoIn = (): boolean => into(breweryAt(farmOf(player), vat).vat) && holds(player, key) >= amount;
    if (!into(breweryAt(farmOf(player), vat).vat)) {
        player.sendMessage("You can't add that to the vat now.");
    } else if (player.skills.getLevel('cooking') < level) {
        player.sendMessage(`You need a Cooking level of ${level} to brew that.`);
    } else if (holds(player, key) < amount) {
        player.sendMessage(`You need ${amount} lots of ${name} for that.`);
    } else {
        swings(player, animation, sound);
        if ((await takes(player, 2)) && mayGoIn()) {
            usesUp(player, key, amount, leaves);
            makes(player, vat);
            shows(player, vat);
            player.sendMessage(typeof says === 'string' ? says : says(name));
        }
    }
};

const turnsValve: objectInteractionActionHandler = async ({ player, object }) => {
    const at = vatOf(object.objectId);
    const brewery = breweryAt(farmOf(player), at);
    if (!brewery.vat) {
        player.sendMessage('The vat is empty.');
        return;
    }
    if (brewery.barrel) {
        player.sendMessage('The barrel has to be emptied first.');
        return;
    }
    swings(player, Seq.TURNS_VALVE, 'farming_valve');
    if (!(await takes(player, 2)) || !brewery.vat || brewery.barrel) {
        return;
    }
    const barrel = runsOut(farmOf(player), at);
    shows(player, at);
    if (barrel.holds === 'ale') {
        player.skills.addExp('cooking', brews[barrel.brew].experience);
    }
    player.sendMessage('You turn the valve, and the barrel fills up.');
};

const measures: objectInteractionActionHandler = ({ player, object }) => {
    const { barrel } = breweryAt(farmOf(player), vatOf(object.objectId));
    if (barrel) {
        player.sendMessage(
            `There ${barrel.left === 1 ? 'is 1 pint' : `are ${barrel.left} pints`} of ${brews[barrel.brew].called} left in the barrel.`,
        );
    }
};

const empties: objectInteractionActionHandler = async ({ player, object }) => {
    const at = vatOf(object.objectId);
    const brewery = breweryAt(farmOf(player), at);
    if (!brewery.barrel || brewery.barrel.holds === 'ale') {
        return;
    }
    swings(player, Seq.TURNS_VALVE, 'farming_emptybarrel');
    if ((await takes(player, 2)) && brewery.barrel) {
        draws(farmOf(player), at, BARREL_HOLDS);
        shows(player, at);
        player.sendMessage('You drain the barrel.');
    }
};

const fills =
    (
        empty: string,
        pints: number,
        animation: number,
        full: (brew: (typeof brews)[number], kind: number) => string,
    ): itemOnObjectActionHandler =>
    async ({ player, object }) => {
        const at = vatOf(object.objectId);
        const canDraw = (): boolean => {
            const { barrel } = breweryAt(farmOf(player), at);
            return barrel?.holds === 'ale' && barrel.left >= pints;
        };
        const { barrel } = breweryAt(farmOf(player), at);
        if (!barrel) {
            player.sendMessage('The barrel is empty.');
        } else if (barrel.holds !== 'ale') {
            player.sendMessage("You can't drink that. It has to be drained away.");
        } else if (!canDraw()) {
            player.sendMessage('There is not enough left in the barrel for that.');
        } else {
            swings(player, animation, 'farming_pourpint');
            if ((await takes(player, 2)) && canDraw() && swaps(player, empty, full(brews[barrel.brew], barrel.mature ? 1 : 0))) {
                draws(farmOf(player), at, pints);
                shows(player, at);
            }
        }
    };

const crushesApples: itemOnObjectActionHandler = async ({ player }) => {
    const hasAll = (): boolean => holds(player, APPLE) >= APPLES && holds(player, BUCKET) > 0;
    if (!hasAll()) {
        player.sendMessage('You need four cooking apples and an empty bucket to make apple mush.');
        return;
    }
    player.playAnimation(Seq.CRUSHES);
    player.playGraphics(APPLES_CRUSHED);
    if ((await takes(player, 4)) && hasAll()) {
        usesUp(player, APPLE, APPLES);
        swaps(player, BUCKET, MUSH);
        player.sendMessage('You crush the apples, and collect the mush in your bucket.');
    }
};

const scoopsKeg: itemOnItemActionHandler = async ({ player }) => {
    swings(player, Seq.SCOOPS, 'farming_scoop');
    if ((await takes(player, 2)) && swaps(player, 'rs:calquat_fruit', KEG)) {
        player.sendMessage('You scoop the flesh out of the calquat fruit, and have a keg.');
    }
};

whenTimePasses('brewing', (player, hasJustCome) => {
    const farm = farmOf(player);
    const changed = brewsOn(farm, Date.now(), rolls);
    (hasJustCome ? Object.keys(farm.breweries ?? {}) : changed).filter(vat => VATS.includes(vat)).forEach(vat => shows(player, vat));
});

export default {
    pluginId: 'rs:brewing',
    hooks: [
        { type: 'item_on_object', objectIds: VATS, itemIds: [...ADDINGS.keys()], walkTo: true, scriptArriveDelay: true, handler: adds },
        { type: 'object_interaction', objectIds: VALVES, options: 'turn', walkTo: true, handler: turnsValve },
        { type: 'object_interaction', objectIds: BARRELS, options: 'level', walkTo: true, handler: measures },
        { type: 'object_interaction', objectIds: BARRELS, options: 'drain', walkTo: true, handler: empties },
        {
            type: 'item_on_object',
            objectIds: BARRELS,
            itemIds: GLASS,
            walkTo: true,
            scriptArriveDelay: true,
            handler: fills(GLASS, 1, Seq.FILLS_GLASS, ({ glass }, kind) => glass[kind]),
        },
        {
            type: 'item_on_object',
            objectIds: BARRELS,
            itemIds: KEG,
            walkTo: true,
            scriptArriveDelay: true,
            handler: fills(KEG, KEG_HOLDS, Seq.FILLS_KEG, ({ keg }, kind) => `${keg[kind]}${KEG_HOLDS}`),
        },
        {
            type: 'item_on_object',
            objectIds: APPLE_BARREL,
            itemIds: [APPLE, BUCKET],
            walkTo: true,
            scriptArriveDelay: true,
            handler: crushesApples,
        },
        { type: 'item_on_item', items: [{ item1: 'rs:knife', item2: 'rs:calquat_fruit' }], handler: scoopsKeg },
    ],
} satisfies ContentPlugin;
