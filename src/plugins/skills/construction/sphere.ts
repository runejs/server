/**
 * The sphere of an elemental balance: "unbalanced on the two elemental axes, earth-air and fire-water. The direction in which it is most unbalanced can be
 * seen by its colour" (the game book). A strike moves its element by one, and each better spell by one more; there is no end to how far (OSRS, rsprox 2746).
 */
const ELEMENTS = {
    fire: { axis: 'fire', way: 1, colour: 'red' },
    water: { axis: 'fire', way: -1, colour: 'blue' },
    earth: { axis: 'earth', way: 1, colour: 'green' },
    wind: { axis: 'earth', way: -1, colour: 'cyan' },
} as const;
type Element = keyof typeof ELEMENTS;
const STRENGTHS = ['strike', 'bolt', 'blast', 'wave'];
/** As the cache has them, after the white one, six shades of each. */
const COLOURS = ['red', 'blue', 'green', 'cyan'];
const SHADES = 6;

/** What a spell does to it: rs:fire_bolt moves it two towards fire. Nothing for a spell of no element. */
export const pushOf = (spell: string): { element: Element; steps: number } | undefined => {
    const [, element, strength] = /^rs:(fire|water|earth|wind)_(strike|bolt|blast|wave)$/.exec(spell) ?? [];
    return element ? { element: element as Element, steps: STRENGTHS.indexOf(strength) + 1 } : undefined;
};

export class Sphere {
    public constructor(private readonly off: { fire: number; earth: number }) {}

    public push(element: Element, steps: number): void {
        const { axis, way } = ELEMENTS[element];
        this.off[axis] += way * steps;
    }

    public get balanced(): boolean {
        return this.off.fire === 0 && this.off.earth === 0;
    }

    /** Which of its 25 looks it has: the white one, or the shade of what it is furthest off by. */
    public get look(): number {
        if (this.balanced) {
            return 0;
        }
        const { fire, earth } = this.off;
        const worse = Math.abs(fire) >= Math.abs(earth) ? 'fire' : 'earth';
        const by = this.off[worse];
        const { colour } = Object.values(ELEMENTS).find(({ axis, way }) => axis === worse && way === Math.sign(by))!;
        return COLOURS.indexOf(colour) * SHADES + Math.min(SHADES, Math.abs(by));
    }
}
