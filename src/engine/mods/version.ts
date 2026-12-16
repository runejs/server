/**
 * Mod versions and the ranges a dependency asks for: `major.minor.patch`, and `1.2.3` (exactly), `^1.2.3` (same
 * major, at least this), `~1.2.3` (same major and minor, at least this), `>=1.2.3`, or `*`. Nothing more is needed
 * between content packs; anything else is refused rather than guessed at.
 */

type Version = [number, number, number];

const VERSION_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const RANGE_PATTERN = /^(\^|~|>=)?((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))$/;

const parse = (version: string): Version | null => {
    const match = VERSION_PATTERN.exec(version ?? '');
    return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
};

const compare = (a: Version, b: Version): number => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

export const isVersion = (version: string): boolean => parse(version) !== null;

export const isVersionRange = (range: string): boolean => range === '*' || RANGE_PATTERN.test(range ?? '');

/** Whether `version` is one `range` accepts. */
export const satisfies = (version: string, range: string): boolean => {
    const have = parse(version);
    if (!have || !isVersionRange(range)) {
        return false;
    }
    if (range === '*') {
        return true;
    }
    const [, operator, wanted] = RANGE_PATTERN.exec(range)!;
    const want = parse(wanted)!;
    switch (operator) {
        case '^':
            return have[0] === want[0] && compare(have, want) >= 0;
        case '~':
            return have[0] === want[0] && have[1] === want[1] && compare(have, want) >= 0;
        case '>=':
            return compare(have, want) >= 0;
        default:
            return compare(have, want) === 0;
    }
};
