/**
 * The game of hangman: a word, the letters found, and how far the figure is built. "If you guess incorrectly, the game builds up until the puppet gets
 * hung"; a letter at a time, or up to five at once (Jagex's manual, article 2565, 28 August 2006), of which one that is wrong shows none (the game book).
 */
export const MOST_LETTERS = 5;
/** The figure's forms, from the bare one to the hanged (the cache's ten; "Oh no! He's been hanged!"). */
export const FORMS = 10;

/**
 * UNVERIFIED (MF-156): which of these were there in 2006. They are the OSRS wiki's hundred, after a list of Jagex's of 29 March 2020; Falador and the
 * gargoyle stand in it twice. BASILISK is on a film of 2006-07 (SlF81mtidlA, 1:45).
 */
export const WORDS = (
    'ABYSSAL ADAMANTITE ALKHARID ARDOUGNE ASGARNIA AVANTOE BANSHEE BARROWS BASILISK BLOODVELD BOBTHECAT BRIMHAVEN BURTHORPE CADANTINE CAMELOT CANIFIS ' +
    'CATHERBY CHAOSDRUID CHAOSDWARF CHOMPYBIRD COCKATRICE CRANDOR DAGANNOTH DORGESHUUN DRAGON DRAYNOR DUSTDEVIL DWARFWEED EDGEVILLE ENTRANA FALADOR ' +
    'FALADOR FELDIP FIREGIANT FREMENNIK GARGOYLE GARGOYLE GOBLIN GRANDTREE GUAMLEAF GUTANOTH GUTHIX HELLHOUND HIGHWAYMAN HILLGIANT HOBGOBLIN ICEGIANT ' +
    'ICEQUEEN ICETROLL ICEWARRIOR ICEWOLF IRITLEAF ISAFDAR JOGRE KALPHITE KANDARIN KARAMJA KELDAGRIM KHAZARD KWUARM LANTADYME LLETYA LUMBRIDGE ' +
    'MARRENTILL MENAPHOS MISTHALIN MITHRIL MORTTON MORYTANIA MOSSGIANT NECHRYAEL NIGHTSHADE PALADIN PHASMATYS PORTSARIM PRIFDDINAS PYREFIEND ' +
    'RANARRWEED RELLEKKA RIMMINGTON RUNESCAPE RUNITE SARADOMIN SKELETON SNAPDRAGON SNAPEGRASS SOPHANEM SOULLESS SPIRITTREE TARROMIN TAVERLEY ' +
    'TERRORBIRD TIRANNWN TOADFLAX TORSTOL UGTHANKI UNICORN VARROCK YANILLE ZAMORAK'
).split(' ');

export class Hangman {
    private readonly found = new Set<string>();
    /** The figure's form now, from nought. */
    public form = 0;

    public constructor(public readonly word: string) {}

    /** The word as it is known: a stroke for each letter that is not. */
    public get shown(): string {
        return [...this.word].map(letter => (this.found.has(letter) ? letter : '_')).join('');
    }

    public get won(): boolean {
        return this.shown === this.word;
    }

    public get lost(): boolean {
        return this.form === FORMS - 1;
    }

    public knows(letter: string): boolean {
        return this.found.has(letter);
    }

    /** Whether all of these are in the word: only then are they shown, and otherwise the figure grows. */
    public guess(letters: string[]): boolean {
        if (letters.every(letter => this.word.includes(letter))) {
            letters.forEach(letter => this.found.add(letter));
            return true;
        }
        this.form++;
        return false;
    }
}
