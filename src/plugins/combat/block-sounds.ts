import type { CacheRef } from '@engine/config/cache-refs';
import { findItem } from '@engine/config/config-handler';
import type { ItemDetails } from '@engine/config/item-config';
import type { Player } from '@engine/world/actor/player/player';
import * as data from '../../../data/config/block-sounds.json';

/** The items one row speaks of, by their keys, and what is heard on them: `body` leaves it to what is worn under the shield. */
interface Row {
    items: string;
    sound: string;
}

const LEFT_TO_THE_BODY = 'body';
const sounds: Record<string, CacheRef[]> = data.sounds;
const rowsOf = (rows: Row[]) => rows.map(({ items, sound }) => ({ fits: new RegExp(`^rs:(${items})$`), sound }));
const shields = rowsOf(data.shields);
const bodies = rowsOf(data.bodies);

const heardOn = (rows: ReturnType<typeof rowsOf>, { key }: Pick<ItemDetails, 'key'>): string | undefined =>
    rows.find(({ fits }) => fits.test(key))?.sound;

/** The sounds, one of which is heard when a blow is turned by this shield and this body (none: nothing worn there); empty where it is not known. */
export const blockSoundsOn = (shield?: Pick<ItemDetails, 'key'>, body?: Pick<ItemDetails, 'key'>): CacheRef[] => {
    const onShield = shield ? heardOn(shields, shield) : LEFT_TO_THE_BODY;
    const kind = onShield !== LEFT_TO_THE_BODY ? onShield : body ? heardOn(bodies, body) : data.bare;
    return kind === undefined ? [] : sounds[kind];
};

const wornOf = (player: Player, slot: 'off_hand' | 'torso'): ItemDetails | undefined => {
    const item = player.getEquippedItem(slot);
    return (item && findItem(item.itemId)) || undefined;
};

export const blockSoundsOf = (player: Player): CacheRef[] => blockSoundsOn(wornOf(player, 'off_hand'), wornOf(player, 'torso'));
