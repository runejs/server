import { somethingInside } from '../../../data/config/furniture.json';

const AS_IN_THE_GAME = somethingInside.oneIn;

/** How often a search of a crate, chest, drawer or the like finds some small thing, for a scene that must not leave it to the dice: never, always, or as in the game. */
export const searchesFind = (how: 'nothing' | 'something' | 'as in the game'): void => {
    somethingInside.oneIn = { nothing: Number.POSITIVE_INFINITY, something: 1, 'as in the game': AS_IN_THE_GAME }[how];
};
