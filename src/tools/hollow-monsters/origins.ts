import { type NpcPresetConfiguration, type NpcServerConfig } from '@engine/config/npc-config';
import _ from 'lodash';

type Raw = NpcServerConfig & {
    variations?: ({ suffix: string | number } & NpcServerConfig)[];
    /** What the NPC rightly has none of, by the check's name for it, and why (no drops, no block on its skeleton). */
    ___nothing?: Record<string, string>;
};

/**
 * Whose word a value in an NPC's config is, read from the files as they are written: the NPC's own, the NPC's it is a
 * variation of, or a preset's. The order is the loader's (loadNpcConfigurations): a variation over its presets, over its
 * base, over the base's presets, the last preset named over the first.
 */
export class Origins {
    private readonly presets: NpcPresetConfiguration = {};
    private readonly layers = new Map<string, { whose: string; raw: Raw }[]>();

    public constructor(files: Record<string, unknown>[]) {
        for (const file of files) {
            Object.assign(this.presets, file.presets ?? {});
        }
        for (const file of files) {
            for (const [key, entry] of Object.entries(file)) {
                if (key === 'presets') {
                    continue;
                }
                const raw = entry as Raw;
                this.add(key, { whose: 'own', raw });
                for (const variation of raw.variations ?? []) {
                    this.add(`${key}:${variation.suffix}`, { whose: 'own', raw: variation }, { whose: `${key}'s`, raw });
                }
            }
        }
    }

    /** Whose the value at a path is; undefined when nobody says. */
    public of(key: string, path: string[]): string | undefined {
        for (const { whose, raw } of this.layers.get(key) ?? []) {
            if (_.get(raw, path) !== undefined) {
                return whose;
            }
            const preset = this.presetWith(raw, path, new Set());
            if (preset) {
                return `preset ${preset}`;
            }
        }
        return undefined;
    }

    /** Why the NPC rightly has no such value, where its config says so. */
    public nothing(key: string, field: string): string | undefined {
        return this.layers
            .get(key)
            ?.map(({ raw }) => raw.___nothing?.[field])
            .find(reason => reason);
    }

    private add(key: string, ...layers: { whose: string; raw: Raw }[]): void {
        this.layers.set(key, [...(this.layers.get(key) ?? []), ...layers]);
    }

    private presetWith(raw: NpcServerConfig, path: string[], seen: Set<string>): string | undefined {
        for (const name of [raw.extends ?? []].flat().reverse()) {
            const preset = this.presets[name];
            if (!preset || seen.has(name)) {
                continue;
            }
            if (_.get(preset, path) !== undefined) {
                return name;
            }
            const deeper = this.presetWith(preset, path, new Set([...seen, name]));
            if (deeper) {
                return deeper;
            }
        }
        return undefined;
    }
}
