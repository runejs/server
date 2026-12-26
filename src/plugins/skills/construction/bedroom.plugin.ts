import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import type { Appearance } from '@engine/world/actor/player/player-data';
import { SERVICES, type Service } from '@plugins/npcs/makeover/hairdresser.plugin';
import { type PickerScreen, openPicker, pickerHooks } from '@plugins/npcs/makeover/picker';
import { CATALOGUES, type Catalogue } from '@plugins/npcs/varrock/thessalia.plugin';
import { homeOf } from './home';
import { piecesOf } from './rooms';

/**
 * What a bedroom is for: another haircut or beard at the dresser and other clothes from the wardrobe, for nothing, more of them the better the piece
 * (Jagex's manual, article 2563, 28 August 2006), and the time.
 *
 * UNVERIFIED (MF-127): that they come up on the hairdresser's, Thessalia's and Yrsa's screens, the only ones the 435 cache has for it, in the order of
 * their pictures; what is said of one that takes a better piece is ours. What the manual calls the "hand type" has no screen in the cache, and is left out.
 * A film of 2006-07 of a dresser and a wardrobe used would settle them.
 */
const BETTER = (piece: string): string => `You need a better ${piece} for that.`;

const woman = ({ appearance }: Player): boolean => appearance.gender === 1;
const dress = (player: Player, look: Partial<Appearance>): void => {
    player.interfaceState.closeAllSlots();
    player.appearance = { ...player.appearance, ...look };
    player.updateFlags.appearanceUpdateRequired = true;
};

/** Asks which of several, or takes the only one; null for none. */
const whichOf = async <T>(player: Player, offers: [string, T][]): Promise<T | null> => {
    if (offers.length < 2) {
        return offers[0]?.[1] ?? null;
    }
    let chosen: T | null = null;
    await dialogue(
        [player],
        [options => offers.flatMap(([label, offer]): [string, DialogueTree] => [label, [execute(() => (chosen = offer))]])],
    );
    return chosen;
};

/** How many of the beards, a man's and a woman's haircuts and the colours each dresser has. */
const DRESSERS = [
    { beards: 1, mans: 0, womans: 0, colours: 0 },
    { beards: 4, mans: 0, womans: 5, colours: 0 },
    { beards: 8, mans: 0, womans: 7, colours: 0 },
    { beards: 8, mans: 4, womans: 9, colours: 0 },
    { beards: 8, mans: 9, womans: 9, colours: 0 },
    { beards: 8, mans: 9, womans: 9, colours: 7 },
    { beards: 8, mans: 9, womans: 10, colours: 12 },
];
const dressers = piecesOf('bedroom', 'dresser').map(({ objects }) => objects[0]);
/** poh_shave_at_stand for the two stands, and poh_pose_at_dresser. */
const PREEN = { stand: 3669, dresser: 3670 };
const STANDS = 2;
// UNVERIFIED (MF-168): by Jagex's name alone, poh_change_hair. A recording of hair changed at a dresser would settle it.
const CHANGE_SOUND = 'rs:sound/poh_change_hair';

const preen: objectInteractionActionHandler = async ({ player, object }) => {
    const place = dressers.indexOf(object.objectId);
    const { beards, mans, womans, colours } = DRESSERS[place];
    const offers: [string, { service: Service; styles: number }][] = (
        woman(player)
            ? ([['Haircut', { service: SERVICES.womansHair, styles: womans }]] as const)
            : ([
                  ['Shave', { service: SERVICES.shave, styles: beards }],
                  ['Haircut', { service: SERVICES.mansHair, styles: mans }],
              ] as const)
    )
        .filter(([, { styles }]) => styles > 0)
        .map(([label, offer]) => [label, offer]);
    if (!homeOf(player)) {
        return;
    }
    const chosen = await whichOf(player, offers);
    if (!chosen || !homeOf(player)) {
        if (!offers.length) {
            player.sendMessage(BETTER('dresser'));
        }
        return;
    }
    const { service, styles } = chosen;
    const [kit, colour] = [service.kits.indexOf(player.appearance[service.part]) + 1, player.appearance.hairColor + 1];
    player.playAnimation(place < STANDS ? PREEN.stand : PREEN.dresser);
    openPicker(
        player,
        service.screen,
        [kit, colour],
        ([style, shade]) => {
            dress(player, { ...(style ? { [service.part]: service.kits[style - 1] } : {}), hairColor: shade - 1 });
            player.playSound(CHANGE_SOUND);
        },
        (choice, value) => (value > (choice === 0 ? styles : colours) ? BETTER('dresser') : null),
    );
};

/** Yrsa's screen: the six colours of a shoe, whose pictures are items the game keeps for it (Lost City 289's viking_clothing_shopkeeper.rs2). */
const SHOE_COLOURS = 6;
const SHOES: PickerScreen & { pictures: number } = {
    widget: 200,
    confirm: 89,
    choices: [{ varp: 261, buttons: new Map(Array.from({ length: SHOE_COLOURS }, (_, colour) => [96 + colour, colour + 1])) }],
    pictures: 90,
};
const SHOE_PICTURES = ['rs:shoe', 'rs:shoe:3681', 'rs:shoe:3682', 'rs:shoe:3683', 'rs:shoe:3684', 'rs:shoe:3685'];
const PICTURE_ZOOM = 200;

const changeShoes = (player: Player): void => {
    SHOE_PICTURES.forEach((shoe, picture) =>
        player.outgoingPackets.setItemOnWidget(SHOES.widget, SHOES.pictures + picture, gameId(shoe), PICTURE_ZOOM),
    );
    player.modifyWidget(SHOES.widget, { childId: SHOES.confirm, text: 'CONFIRM' });
    openPicker(player, SHOES, [player.appearance.feetColor + 1], ([colour]) => dress(player, { feetColor: colour - 1 }));
};

/** Whether each wardrobe has other sleeves, tops, colours of a top, legwear and its colours; all have the shoes. */
const WARDROBES = [
    {},
    {},
    { sleeves: true },
    { sleeves: true, tops: true },
    { sleeves: true, tops: true, topColours: true },
    { sleeves: true, tops: true, topColours: true, legs: true },
    { sleeves: true, tops: true, topColours: true, legs: true, legColours: true },
] as { sleeves?: boolean; tops?: boolean; topColours?: boolean; legs?: boolean; legColours?: boolean }[];
const wardrobes = piecesOf('bedroom', 'wardrobe').map(({ objects }) => objects[0]);
/** poh_drawers_open, poh_wardrobe_inspect and poh_wardrobe_wooden_inspect, by the piece: a box, drawers, a wardrobe, drawers, and wardrobes. */
const REACH_IN = [3681, 3681, 3672, 3681, 3672, 3672, 3671];
const pickFrom = (player: Player, catalogue: Catalogue, allowed: boolean[]): void => {
    player.modifyWidget(catalogue.screen.widget, { childId: catalogue.screen.confirm, text: 'CONFIRM' });
    openPicker(
        player,
        catalogue.screen,
        catalogue.worn(player.appearance),
        picked => {
            if (picked.includes(0)) {
                player.sendMessage(catalogue.incomplete);
            } else {
                dress(player, catalogue.wear(player.appearance, picked));
            }
        },
        choice => (allowed[choice] ? null : BETTER('wardrobe')),
    );
};

const changeClothes: objectInteractionActionHandler = async ({ player, object }) => {
    const place = wardrobes.indexOf(object.objectId);
    const { sleeves, tops, topColours, legs, legColours } = WARDROBES[place];
    if (!homeOf(player)) {
        return;
    }
    const change = await whichOf<() => void>(player, [
        ['Shoes', () => changeShoes(player)],
        ...(sleeves
            ? ([
                  ['Top', () => pickFrom(player, woman(player) ? CATALOGUES.womansTop : CATALOGUES.mansTop, [!!tops, true, !!topColours])],
              ] as [string, () => void][])
            : []),
        ...(legs
            ? ([
                  [
                      'Legwear',
                      () => pickFrom(player, woman(player) ? CATALOGUES.womansLegwear : CATALOGUES.mansLegwear, [true, !!legColours]),
                  ],
              ] as [string, () => void][])
            : []),
    ]);
    if (change && homeOf(player)) {
        player.playAnimation(REACH_IN[place]);
        change();
    }
};

const CLOCKS = piecesOf('bedroom', 'clock').map(({ objects, icon }) => [objects[0], icon] as const);

/**
 * The time by a house's clock: there is only one hour, that of Rune (the OSRS wiki's Oak clock: "It's twenty to Rune.", "It's a quarter past Rune.",
 * "It's Rune o'clock."). It goes by the server's own.
 *
 * UNVERIFIED (MF-128): the phrases between those three. A film of 2006-07 of a clock read would settle them.
 */
const NUMBERS =
    'one two three four five six seven eight nine ten eleven twelve thirteen fourteen quarter sixteen seventeen eighteen nineteen twenty twenty-one twenty-two twenty-three twenty-four twenty-five twenty-six twenty-seven twenty-eight twenty-nine half'.split(
        ' ',
    );
export const runeTime = (minutes: number): string => {
    if (minutes === 0) {
        return `It's Rune o'clock.`;
    }
    const past = minutes <= 30;
    const count = past ? minutes : 60 - minutes;
    return `It's ${count === 15 ? 'a ' : ''}${NUMBERS[count - 1]} ${past ? 'past' : 'to'} Rune.`;
};

const readClock: objectInteractionActionHandler = async ({ player, object }) => {
    const [, icon] = CLOCKS.find(([clock]) => clock === object.objectId)!;
    await dialogue([player], [item => [gameId(icon), runeTime(new Date().getMinutes())]]);
};

export default {
    pluginId: 'rs:house_bedroom',
    hooks: [
        { type: 'object_interaction', objectIds: dressers, options: 'preen', walkTo: true, handler: preen },
        { type: 'object_interaction', objectIds: wardrobes, options: 'change-clothes', walkTo: true, handler: changeClothes },
        { type: 'object_interaction', objectIds: CLOCKS.map(([clock]) => clock), options: 'read', walkTo: true, handler: readClock },
        ...pickerHooks(SHOES),
    ],
} satisfies ContentPlugin;
