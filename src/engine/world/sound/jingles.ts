import { type Song, SongKeySchema } from '@engine/config/song-registry';
import { z } from 'zod';

/**
 * The game's jingles by name, and which one plays when (data/config/music/jingles.json).
 *
 * `names` gives game jingles keys: Jagex's name for jingle 29 is advance_attack, so it is rs:advance_attack as well as
 * rs:jingle_29. The names are those of the jingle id space (rune-js-research's gamevals jingle list, checked against
 * the 435's archive 11 by bytes and by what OSRS sends after a level-up).
 *
 * The events name jingles by key:
 * - `levelUp`, per skill: `jingle` on a level, `unlockJingle` on a level in `unlockLevels` (a level that unlocks
 *   something), as 2004scape's levelup script picks them
 * - `questComplete`: one of these, chosen at random by weight, for a quest whose scroll names no jingle of its own
 * - `death`: as the player dies
 */
const SKILL_NAMES = [
    'attack',
    'defence',
    'strength',
    'hitpoints',
    'ranged',
    'prayer',
    'magic',
    'cooking',
    'woodcutting',
    'fletching',
    'fishing',
    'firemaking',
    'crafting',
    'smithing',
    'mining',
    'herblore',
    'agility',
    'thieving',
    'slayer',
    'farming',
    'runecrafting',
    'construction',
] as const;

const LevelUpSchema = z
    .object({
        jingle: SongKeySchema,
        unlockJingle: SongKeySchema.optional(),
        unlockLevels: z.array(z.number().int().min(2).max(99)).default([]),
        // Where the unlock levels come from, and what in them is a guess
        note: z.string().optional(),
    })
    .strict()
    .refine(entry => entry.unlockJingle !== undefined || entry.unlockLevels.length === 0, 'unlockLevels needs an unlockJingle');

export const JinglesFileSchema = z
    .object({
        names: z.record(z.string().regex(/^\d+$/), z.string().regex(/^[a-z0-9_]+$/)).default({}),
        levelUp: z
            .record(z.string(), LevelUpSchema)
            .refine(entries => Object.keys(entries).every(skill => (SKILL_NAMES as readonly string[]).includes(skill)), {
                message: `levelUp is keyed by skill: ${SKILL_NAMES.join(', ')}`,
            })
            .default({}),
        questComplete: z.array(z.object({ jingle: SongKeySchema, weight: z.number().positive() }).strict()).default([]),
        death: SongKeySchema.optional(),
    })
    .strict();

export type JinglesFile = z.infer<typeof JinglesFileSchema>;

/** The game's jingles that have names, as the song registry takes them. */
export const namedGameJingles = (file: JinglesFile): { id: number; name: string }[] =>
    Object.entries(file.names).map(([id, name]) => ({ id: Number(id), name }));

export class JingleEvents {
    private constructor(private readonly file: JinglesFile) {}

    /**
     * The events' jingles, each checked to be a jingle; a key that is not one is an error in the game's data.
     */
    public static load(file: JinglesFile, findSong: (key: string) => Song | null): JingleEvents {
        const keys = [
            ...Object.entries(file.levelUp).flatMap(([skill, entry]) =>
                [entry.jingle, entry.unlockJingle].filter((key): key is string => key !== undefined).map(key => ({ key, where: skill })),
            ),
            ...file.questComplete.map(entry => ({ key: entry.jingle, where: 'questComplete' })),
            ...(file.death ? [{ key: file.death, where: 'death' }] : []),
        ];
        const wrong = keys.filter(({ key }) => findSong(key)?.archive !== 'jingle');
        if (wrong.length) {
            throw new Error(`jingles.json: ${wrong.map(({ key, where }) => `${where} names ${key}, which is no jingle`).join('; ')}`);
        }
        return new JingleEvents(file);
    }

    public static none(): JingleEvents {
        return new JingleEvents(JinglesFileSchema.parse({}));
    }

    /** The jingle for reaching a level in a skill, or null for none. */
    public levelUp(skill: string, level: number): string | null {
        const entry = this.file.levelUp[skill];
        if (!entry) {
            return null;
        }
        return entry.unlockJingle && entry.unlockLevels.includes(level) ? entry.unlockJingle : entry.jingle;
    }

    /** The jingle for a quest completed, picked by weight from a roll in [0, 1). */
    public questComplete(roll: number): string | null {
        const total = this.file.questComplete.reduce((sum, entry) => sum + entry.weight, 0);
        let left = roll * total;
        for (const entry of this.file.questComplete) {
            left -= entry.weight;
            if (left < 0) {
                return entry.jingle;
            }
        }
        return this.file.questComplete.at(-1)?.jingle ?? null;
    }

    /** The jingle as a player dies, or null for none. */
    public death(): string | null {
        return this.file.death ?? null;
    }
}
