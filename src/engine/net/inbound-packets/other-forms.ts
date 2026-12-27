import { logger } from '@runejs/common';

import { isForm } from '@engine/util/varbits';

type Options = readonly (string | null | undefined)[] | null | undefined;

/** Whether an option of this number is there to be clicked: the client shows neither an empty one nor a hidden one. */
export const offers = (options: Options, index: number): boolean => {
    const option = options?.[index];
    return !!option && option.toLowerCase() !== 'hidden';
};

/**
 * Whether a click on an option that the thing clicked does not have may have been meant for another of its forms: an NPC or an object that a
 * varbit or a varp shows the player differently can change in the very tick of the click, and the click was made on what stood there before.
 * Such a click comes to nothing and is no fault. One on an option that no form has is.
 */
export const isForAnotherForm = (forms: readonly number[] | null | undefined, index: number, optionsOf: (id: number) => Options): boolean =>
    !!forms?.some(id => isForm(id) && offers(optionsOf(id), index));

export const dropClick = (what: string, index: number): void => {
    logger.debug(`${what} has changed for the player since they clicked its option ${index + 1}: the click is dropped`);
};
