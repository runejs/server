import type { Player } from '@engine/world/actor/player/player';

/** Told of whoever makes ogre arrows with their own hands: an ogre will have no others. */
export type MadeListener = (maker: Player) => void;
const listeners = new Map<string, MadeListener>();
export const whenOgreArrowsMade = (name: string, listener: MadeListener): void => {
    listeners.set(name, listener);
};
export const ogreArrowsMade = (maker: Player): void => listeners.forEach(listener => listener(maker));
