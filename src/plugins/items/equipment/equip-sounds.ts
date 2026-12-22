import type { ItemDetails } from '@engine/config/item-config';
import * as data from '../../../../data/config/equip-sounds.json';

/** The items of one equipment slot whose name fits a pattern (none: every other item of the slot), and their sound. */
interface EquipSoundKind {
    slot: string;
    name?: string;
    sound: string;
}

const recorded = new Map(Object.entries(data.recorded).flatMap(([sound, items]) => items.map(key => [key, sound] as const)));
const kinds = (data.kinds as EquipSoundKind[]).map(({ slot, name, sound }) => ({ slot, name: new RegExp(name ?? '', 'i'), sound }));

/** What a player hears on putting an item on or taking it off (data/config/equip-sounds.json), or nothing for an item not worn. */
export const equipSound = ({ key, name, equipmentData }: ItemDetails): string | undefined =>
    recorded.get(key) ?? kinds.find(kind => kind.slot === equipmentData?.equipmentSlot && kind.name.test(name))?.sound;
