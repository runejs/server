import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { z } from 'zod';

/**
 * Jagex's names for the 435's own sound effects (data/config/registry/sound-names.json), so content names one as
 * `rs:sound/goblin_attack` where it would write 469. The names come from gamevals' sound list (Jagex's ids) checked
 * against Lost City 377's synth files by their bytes (buildSoundNames, src/tools/sound-names); the ids the two name
 * differently are left unnamed, on the file's review list.
 */
export const SoundNamesFileSchema = z
    .object({
        sources: z.string(),
        names: z.record(z.string().regex(/^[a-z0-9_]+$/), z.number().int().min(0)),
        gamevals_only: z.array(z.number().int().min(0)),
        review: z.array(
            z.object({ id: z.number().int().min(0), gamevals: z.string().nullable(), lost_city: z.array(z.string()) }).strict(),
        ),
        unkeyable: z.array(z.object({ id: z.number().int().min(0), name: z.string() }).strict()),
    })
    .strict();

export type SoundNamesFile = z.infer<typeof SoundNamesFileSchema>;

export class SoundNames {
    private readonly byId = new Map<number, string>();

    public constructor(private readonly byName: ReadonlyMap<string, number>) {
        for (const [name, id] of byName) {
            if (this.byId.has(id)) {
                throw new Error(`Sound ${id} is named both ${this.byId.get(id)} and ${name}.`);
            }
            this.byId.set(id, name);
        }
    }

    public static load(path: string): SoundNames {
        const file = SoundNamesFileSchema.parse(JSON.parse(readFileSync(path, 'utf8')));
        return new SoundNames(new Map(Object.entries(file.names)));
    }

    /** The id a name gives, or undefined. */
    public idOf(name: string): number | undefined {
        return this.byName.get(name);
    }

    /** The name of an id, or undefined for one without (on the review list, or past the 435's). */
    public nameOf(id: number): string | undefined {
        return this.byId.get(id);
    }

    public get names(): ReadonlyMap<string, number> {
        return this.byName;
    }
}

/**
 * The names the two sources agree on, by the sounds' bytes: for every id of ours, gamevals' name when Lost City names
 * the same bytes that (both) or nothing real (gamevals only, as when Lost City's file is a placeholder `sound_<n>` or
 * absent, or names the same bytes at another of our ids, a copy); otherwise the id goes to review, unnamed.
 */
export const buildSoundNames = (
    /** Our sounds' bytes by id. */
    ours: ReadonlyMap<number, Uint8Array>,
    /** gamevals' names by id. */
    gamevals: ReadonlyMap<number, string>,
    /** Lost City's synth files: name (the file's) and bytes. */
    lostCity: Iterable<{ name: string; bytes: Uint8Array }>,
): SoundNamesFile & { counts: Record<'both' | 'gamevals' | 'review' | 'unkeyable' | 'none', number> } => {
    const digest = (bytes: Uint8Array) => createHash('sha1').update(bytes).digest('hex');
    // Keys are lower case: Jagex's names are compared and kept so (POH_man_trap is poh_man_trap)
    const lostCityNames = new Map<string, Set<string>>();
    for (const { name, bytes } of lostCity) {
        if (/^sound_\d+$/.test(name)) {
            continue;
        }
        const key = digest(bytes);
        lostCityNames.set(key, new Set([...(lostCityNames.get(key) ?? []), name.toLowerCase()]));
    }
    const lower = new Map([...gamevals].map(([id, name]) => [id, name.toLowerCase()]));
    // Every name Lost City gives, and the bytes it gives it to: a gamevals name Lost City puts on other bytes is in doubt.
    // Compared without underscores, as the two spell some names differently (Lost City's steel2, gamevals' steel_2).
    const bare = (text: string) => text.replace(/_/g, '');
    const lostCityBytesOf = new Map<string, Set<string>>();
    for (const [key, set] of lostCityNames) {
        for (const each of set) {
            lostCityBytesOf.set(bare(each), new Set([...(lostCityBytesOf.get(bare(each)) ?? []), key]));
        }
    }
    const digests = new Map([...ours].map(([id, bytes]) => [id, digest(bytes)]));
    const idsByDigest = new Map<string, number[]>();
    for (const [id, key] of digests) {
        idsByDigest.set(key, [...(idsByDigest.get(key) ?? []), id]);
    }
    const names: Record<string, number> = {};
    const gamevalsOnly: number[] = [];
    const review: SoundNamesFile['review'] = [];
    const unkeyable: SoundNamesFile['unkeyable'] = [];
    const counts = { both: 0, gamevals: 0, review: 0, unkeyable: 0, none: 0 };
    for (const id of [...ours.keys()].sort((a, b) => a - b)) {
        const key = digests.get(id)!;
        const lost = lostCityNames.get(key) ?? new Set<string>();
        const name = lower.get(id);
        const copyNamedElsewhere = (idsByDigest.get(key) ?? []).some(other => other !== id && lost.has(lower.get(other) ?? ''));
        // Lost City gives this name to bytes that are another of our sounds: the two sources disagree on which sound it
        // is. (Bytes we hold nowhere are the same sound at another version, Lost City's build against our cache's.)
        const nameOnOtherBytes =
            name !== undefined && [...(lostCityBytesOf.get(bare(name)) ?? [])].some(other => other !== key && idsByDigest.has(other));
        // A name a key cannot hold (a space, a sharp: charmflute_a#) is listed as it is, never rewritten
        const keyable = name === undefined || /^[a-z0-9_]+$/.test(name);
        if (name !== undefined && names[name] !== undefined) {
            throw new Error(`Sounds ${names[name]} and ${id} are both named ${name}.`);
        }
        if (!keyable && (lost.has(name!) || lost.size === 0 || copyNamedElsewhere)) {
            unkeyable.push({ id, name: name! });
            counts.unkeyable++;
        } else if (name !== undefined && lost.has(name)) {
            names[name] = id;
            counts.both++;
        } else if (name !== undefined && (lost.size === 0 || copyNamedElsewhere) && !nameOnOtherBytes) {
            names[name] = id;
            gamevalsOnly.push(id);
            counts.gamevals++;
        } else if (name !== undefined || lost.size > 0) {
            review.push({ id, gamevals: name ?? null, lost_city: [...lost].sort() });
            counts.review++;
        } else {
            counts.none++;
        }
    }
    return {
        sources:
            "Jagex's names for the 435's sound effects (archive 4), in lower case, by id: gamevals' sound list (OSRS cache 2807, Jagex's id space) compared with Lost City 377's synth files by their bytes (Lost City's synth.pack numbers its own build, not Jagex's ids). 'names' holds every id both agree on, and every id Lost City names nothing real, whose name is gamevals' alone ('gamevals_only': OSRS's current names, which a later update may have given an old sound). 'review' holds the ids the two name differently, and the ids gamevals names with a name Lost City gives to other bytes: unnamed until someone decides. 'unkeyable' holds names a key cannot spell (a space, a sharp), unnamed rather than rewritten. Written by src/tools/sounds/names.ts; do not edit by hand.",
        names,
        gamevals_only: gamevalsOnly,
        review,
        unkeyable,
        counts,
    };
};
