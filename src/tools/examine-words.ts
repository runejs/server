const word = /[A-Za-z][A-Za-z']*/g;
const plain = (text: string): string => text.toLowerCase().replace(/'s?$/, '');
/** The words of a text one after another, for finding a name of several words in it. */
const sequence = (text: string): string[] => text.toLowerCase().match(/[a-z0-9'-]+/g) ?? [];

/** Every run of two words or more, up to so many, in a text. */
const runs = function* (text: string, longest: number): Generator<string> {
    const words = sequence(text);
    for (let from = 0; from < words.length; from++) {
        for (let length = 2; length <= longest && from + length <= words.length; length++) {
            yield words.slice(from, from + length).join(' ');
        }
    }
};

/** Every word in the texts, as {@link laterThan2006} knows them. */
export const wordsOf = (texts: Iterable<string>): Set<string> => {
    const words = new Set<string>();
    for (const text of texts) {
        for (const [found] of text.matchAll(word)) {
            words.add(plain(found));
        }
    }
    return words;
};

/** The names in a text that are not among the words known: what it capitalises, but for the first word of a sentence. */
export const unknownNames = (text: string, known: ReadonlySet<string>): string[] =>
    [...text.matchAll(word)]
        .filter(({ index }) => !/(^|[.!?:"'(] *)$/.test(text.slice(0, index)))
        .map(([found]) => found)
        .filter(found => /^[A-Z]/.test(found) && !known.has(plain(found)) && !known.has(plain(found).replace(/s$/, '')));

/**
 * Places, people and things that came after October 2006, and words of a later day. Not Gielinor, Prifddinas or summoning, which
 * the game of 2006 has: a globe of Gielinor, a book on Prifddinas' history, a sigil for summoning Agrith-Naar.
 */
export const LATER_WORDS =
    /\b(kourend|zeah|varlamore|fossil island|old school|grand exchange|dungeoneering|twisted bow|dark bow|fountain of rune|achievement diar(y|ies)|ferox|leagues? points?|memes?)\b/i;

/**
 * Whether a text names something from after our cache: a capitalised word the game of 2006 does not have (Kourend), or a
 * thing a wiki says came later, by its whole name (a twisted bow), where the texts of the time never use those words together.
 * Of a `dated` thing, one its page says was there by then, only LATER_WORDS count: AMCE is Jagex's own, and a medical box is not the
 * Medical box of a later day.
 */
export const laterThan2006 = (
    known: ReadonlySet<string>,
    laterThings: Iterable<string>,
    textsOfTheTime: Iterable<string> = [],
): ((text: string, dated?: boolean) => boolean) => {
    // A single word is too little to go by: a later monster may be called Vine
    const things = new Set([...laterThings].map(name => sequence(name).join(' ')).filter(name => name.includes(' ')));
    const longest = Math.max(1, ...[...things].map(name => name.split(' ').length));
    for (const text of textsOfTheTime) {
        for (const run of runs(text, longest)) {
            things.delete(run);
        }
    }
    return (text, dated = false) =>
        LATER_WORDS.test(text) ||
        (!dated && (unknownNames(text, known).length > 0 || [...runs(text, longest)].some(run => things.has(run))));
};
