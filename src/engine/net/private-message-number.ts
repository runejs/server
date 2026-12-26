/** Beyond this the buffer's INT24 keeps only the lowest byte of a number. */
const NUMBERS = 0x800000;

/**
 * The number each private message goes out under. The client shows none whose number is among the last hundred it has had, and keeps those for as long as it is
 * open, a restart of the server too: so they begin anywhere, and go out whole.
 */
let next = Math.floor(Math.random() * NUMBERS);

export const nextMessageNumber = (): number => {
    const number = next;
    next = (next + 1) % NUMBERS;
    return number;
};
