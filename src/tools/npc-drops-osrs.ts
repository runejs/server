import { existsSync, readFileSync, writeFileSync } from 'fs';
import { join, relative } from 'path';
import { type DropTable, type NpcPresetConfiguration, resolveNpcExtends } from '@engine/config/npc-config';
import { walk } from './npc-combat-import';
import { OSRS_NAMES } from './slayer-levels';

/**
 * `npm run npcs:drops-osrs -- --drops <snapshot.json> --items <snapshot.json> [--fetch] [--write] [--hand]`: gives
 * the NPCs that still drop only their bones (2004scape has no drop script for them) the OSRS wiki's drops, matched
 * by name and combat level ("Drop level") as the combat import matched them, each item by id: the wiki names items,
 * and its item infoboxes give their OSRS ids, which are ours where our cache has them. An item our cache does not
 * have (later content, as ensouled heads or Wilderness supplies) is left out and named in the NPC's `drop_source`,
 * so the era decides what drops, not the wiki.
 *
 * The wiki gives every drop's overall rate, the herb, gem and rare drop tables' items among them: one main roll that
 * lands on one slot, a slot that rolls a sub-table giving one item, is the same as one group of all those items at
 * their overall rates, which is how they are written. Drops that always come are `always`; tertiary drops roll on
 * their own; clue scrolls are left out (who has one is set by tip.it's pages of October 2006).
 *
 * Not written, and reported: an NPC with no drops on the wiki at its level, or with several variants there that
 * differ; a drop whose rarity is words ("Rare") rather than a number; a main roll whose shares add up past one; and,
 * without `--hand`, an NPC outside the imported files (a quest's or a boss's, kept as written).
 *
 * Written as four-space JSON; run `npx biome format --write` on the changed files after.
 *
 * UNVERIFIED (CB-1): every table this writes is the OSRS wiki's of the day it was fetched, not October 2006's; what a
 * cache of 2006 lacks is left out, but the rates are today's. Wiki pages of 2005-07 list the items, and would settle
 * those.
 */

interface DropRow {
    page_name: string;
    item_name: string;
    drop_json: string;
}

interface Drop {
    'Dropped item': string;
    'Dropped from': string;
    'Drop level': string;
    'Drop type'?: string;
    'Name Notes'?: string;
    Rarity: string;
    'Drop Quantity': string;
    'Quantity Low': number | string;
    'Quantity High': number | string;
    Rolls: number | string;
    Approx: boolean;
}

interface ItemRow {
    item_name: string;
    item_id?: string[];
}

/**
 * The wiki's page of an NPC that shares its name with others, by our name and level: the wiki tells them apart by a place in
 * brackets, which our cache does not have.
 */
const PLACED_PAGES: Record<string, string> = {
    'warrior|48': 'Warrior (Rellekka)',
    'market guard|20': 'Market Guard (Draynor)',
    'mummy|103': 'Mummy (Ancient Pyramid)',
    'mummy|84': "Mummy (Klenter's Pyramid)",
    'dagannoth|90': 'Dagannoth (Waterbirth Island)',
    'cave goblin|3': 'Cave goblin (monster)',
    'rock|111': 'Rock (Troll)',
    'vampire|61': 'Feral Vampyre',
    'snake|24': 'Snake (Ape Atoll)',
    'desert snake|5': 'Snake (desert)',
};

/** The wiki's page of an NPC it calls otherwise, by the identity Jagex's names give the two (npc-looks.ts). */
const PAGES: Record<string, string> = {
    'rs:man:1024': 'Boris',
    'rs:man:1025': 'Imre',
    'rs:man:1026': 'Yuri',
    'rs:woman:1027': 'Svetlana',
    'rs:woman:1028': 'Irina',
    'rs:woman:1029': 'Alexis',
    'rs:wolfman': 'Werewolf',
    'rs:wolfman:1031': 'Werewolf',
    'rs:wolfman:1032': 'Werewolf',
    'rs:wolfwoman': 'Werewolf',
    'rs:wolfwoman:1034': 'Werewolf',
    'rs:wolfwoman:1035': 'Werewolf',
    'rs:monk_of_zamorak:1046': 'Monk of Zamorak (Paterdomus)',
    'rs:archer:1073': 'Archer (Burthorpe)',
    'rs:archer:1074': 'Archer (Burthorpe)',
    'rs:archer:1075': 'Archer (Burthorpe)',
    'rs:elf_warrior': 'Iorwerth Archer',
    'rs:elf_warrior:1184': 'Iorwerth Warrior',
    'rs:elf_warrior:2361': 'Elf Archer',
    'rs:elf_warrior:2362': 'Elf Archer',
    'rs:moss_giant:1681': 'Moss Guardian',
    'rs:skeleton:2036': 'Skeleton (Barrows)',
    'rs:skeleton:2037': 'Skeleton (Barrows)',
    'rs:tarik': 'Tarik (Nardah)',
    'rs:radat': 'Tarik (Nardah)',
    ...Object.fromEntries(
        ['', ':2838', ':2839', ':2840', ':2841', ':2842'].map(suffix => [`rs:zombie_pirate${suffix}`, 'Zombie pirate (Braindeath Island)']),
    ),
};

/** The page's section an NPC is, by Jagex's name for it (mmsnailround, mmsnailpoint), where its level alone fits several. */
const SECTIONS: Record<string, string> = {
    'rs:elf_warrior:1184': 'Iorwerth Warrior#Iorwerth Camp',
    'rs:blood_blamish_snail': 'Blood Blamish Snail#Round',
    'rs:blood_blamish_snail:1233': 'Blood Blamish Snail#Pointed',
    'rs:bruise_blamish_snail': 'Bruise Blamish Snail#Round',
    'rs:bruise_blamish_snail:1235': 'Bruise Blamish Snail#Pointed',
};

/** The ashes that replaced the demons' plain ones on 16 June 2021 (the change notes of each demon's page). */
const DEMON_ASHES = /^(vile|fiendish|malicious|abyssal|infernal) ashes$/i;

/** Items the wiki's drops name with a shape its infoboxes leave out, by Jagex's names (shellround_red+black, shellpoint_blue). */
const SHAPED_ITEMS: Record<string, string> = {
    'blamish myre shell (round)': 'rs:blamish_myre_shell',
    'blamish red shell (round)': 'rs:blamish_red_shell',
    'blamish ochre shell (round)': 'rs:blamish_ochre_shell',
    'blamish blue shell (round)': 'rs:blamish_blue_shell',
    'blamish myre shell (pointed)': 'rs:blamish_myre_shell:3355',
    'blamish red shell (pointed)': 'rs:blamish_red_shell:3357',
    'blamish ochre shell (pointed)': 'rs:blamish_ochre_shell:3359',
    'blamish blue shell (pointed)': 'rs:blamish_blue_shell:3361',
};

// How this import's drop_source begins, so a rerun knows its own tables
const OWN_SOURCE = 'OSRS wiki "';

const fetchBucket = async <T>(bucket: string, fields: string[]): Promise<T[]> => {
    const rows: T[] = [];
    for (let offset = 0; ; offset += 5000) {
        const query = `bucket('${bucket}').select(${fields.map(field => `'${field}'`).join(',')}).limit(5000).offset(${offset}).run()`;
        const response = await fetch(
            `https://oldschool.runescape.wiki/api.php?action=bucket&format=json&query=${encodeURIComponent(query)}`,
            {
                headers: { 'User-Agent': 'RuneJS-research/1.0' },
            },
        );
        const result = (await response.json()) as { error?: string; bucket: T[] };
        if (result.error) {
            throw new Error(`${bucket}: ${result.error}`);
        }
        rows.push(...result.bucket);
        if (result.bucket.length < 5000) {
            return rows;
        }
    }
};

export const fetchDrops = (): Promise<DropRow[]> => fetchBucket<DropRow>('dropsline', ['page_name', 'item_name', 'drop_json']);
export const fetchItems = (): Promise<ItemRow[]> => fetchBucket<ItemRow>('infobox_item', ['item_name', 'item_id']);

// Dropped once on their own roll, apart from the main table
const TERTIARY = /^(champion scroll|long bone|curved bone)/i;
// Drops the wiki gives without a condition that are taken to be a quest stage's (quests we do not run), by the
// wiki variant and item, each with what its drop_source says
const QUEST_DROPS: Record<string, string> = {
    // An always-drop from every scorpion: almost certainly a quest stage's that the wiki does not annotate
    'scorpion|book page 1': 'its "Book page 1" left out: a quest page',
};
// The bones the Odd Old Man of Rag and Bone Man wishes for (the wiki's category Unpolished bones): they drop only while
// that quest asks for them, though the wiki lists them as always
const WISH_LIST = new Set([
    'angry giant rat bone',
    'ankou bone',
    'armoured zombie bone',
    'aviansie wing',
    'baby dragon bone',
    'basilisk bone',
    'bat wing',
    'bear ribs',
    'big frog leg',
    'blue dragon bone',
    'boar bone',
    'catablepon ribs',
    'cave goblin skull',
    'cave horror bone',
    'chicken wing',
    "colonel radick's bone",
    'cow bone',
    'crawling hand bone',
    'crocodile bone',
    'cyclops bone',
    'dagannoth ribs',
    'desert lizard bone',
    'druid ribs',
    'experiment bone',
    'fire giant bone',
    'fox bone',
    'frogeel spine',
    'ghoul bone',
    'giant bat wing',
    'giant rat bone',
    'gnome child bone',
    'goat ribs',
    'goblin skull',
    'hill giant bone',
    'ice giant ribs',
    'infernal mage bone',
    'jackal bone',
    'jogre bone',
    'lizardman bone',
    'lynx bone',
    'minotaur bone',
    'mogre bone',
    'monkey paw',
    'moss giant bone',
    'ogre ribs',
    'ork skull',
    'rabbit bone',
    'ram skull',
    'rat bone',
    'seagull wing',
    'snake spine',
    'sorebones bone',
    'terrorbird wing',
    'tortoise bone',
    'troll bone',
    'turoth leg',
    'ugthanki ribs',
    'undead cow ribs',
    'unicorn bone',
    'vulture wing',
    'wallasalki bone',
    'werewolf bone',
    'wolf bone',
    'zogre bone',
    'zombie bone',
]);
// What else drops only at a quest's stage, by its item's own page on the wiki
const QUEST_ITEMS: Record<string, string> = {
    'cavern key': "Creature of Fenkenstrain's",
    'golden key': "Priest in Peril's",
    'consecration seed': "Roving Elves'",
    'bloody mourner top': "Mourning's End Part I's",
    'mourner letter': "Mourning's End Part I's",
    'snake corpse': "Recipe for Disaster's",
    'shaikahan bones': "after Tai Bwo Wannai Trio's start",
    'orb of protection': "Tree Gnome Village's, out of a chest there",
    'orbs of protection': "Tree Gnome Village's, taken from his satchel by who is after them",
    'amulet of holthion': "Underground Pass's, for who has found the doll",
    'amulet of othanian': "Underground Pass's, for who has found the doll",
    'amulet of doomion': "Underground Pass's, for who has found the doll",
    'chunk of crystal': "Legends' Quest's, handed over by the beaten knight",
    'hunk of crystal': "Legends' Quest's, handed over by the beaten knight",
    'lump of crystal': "Legends' Quest's, handed over by the beaten knight",
    'rashiliyia corpse': "Shilo Village's, upon the dolmen",
    'metal key': 'it goes into the pack of who has none (mercenary-captain.plugin.ts)',
    'cell key 1': 'it drops for who has none (prison-guards.plugin.ts)',
    'cell key 2': 'it drops for who has none (prison-guards.plugin.ts)',
    'slave shirt': 'it drops for who carries none (rowdy-slave.plugin.ts)',
    'slave robe': 'it drops for who carries none (rowdy-slave.plugin.ts)',
    'slave boots': 'it drops for who carries none (rowdy-slave.plugin.ts)',
};
/**
 * The one kind of bones each monkey leaves, where the wiki's page lists both of its kind's: the small zombie of level 82,
 * the larger two (Jagex's mm_zombie_monkey_large), and the guard with the Elder Guards' bearded head (model 4813).
 */
const OTHERS_BONES: Record<string, string> = {
    'rs:monkey_zombie': 'small zombie monkey bones',
    'rs:monkey_zombie:1466': 'small zombie monkey bones',
    'rs:monkey_zombie:1467': 'large zombie monkey bones',
    'rs:monkey_guard:1459': 'bearded gorilla bones',
    'rs:monkey_guard:1460': 'gorilla bones',
};
// What OSRS puts where a 2006 roll gave nothing: of tip.it's 701 pages of October 2006 only the Mr. Hyde random event drops one
const LATER = /^energy potion/i;
/** West Ardougne's Mourners left bones and nothing else for certain in October 2006 (tip.it); their outfit is the hideout's. */
const BONES_ONLY = /^rs:mourner(:23(49|50|51))?$/;
// Left out: who has one, and of which level, is set by tip.it's pages of October 2006
const CLUE = /^clue scroll/i;
// Left out: the key of a clue's locked chest drops only for who carries that clue (the treasure trails' locks.ts); the wiki has it as "Always"
const CLUE_KEY = /^key \((easy|medium|hard|elite)\)$/i;
// Left out: the Abyss's creatures drop pouches by a rule and a rate of their own (abyss-pouch-drops.plugin.ts); the wiki's
// rates for the guardian's and the walker's are from August 2026
const POUCH = /^(small|medium|large|giant) pouch/i;

/**
 * A wiki rarity as our frequency: `always`, or a fraction with its thousands' commas gone; null for words.
 */
export const frequencyOf = (rarity: string): string | null => {
    const text = rarity.trim().replace(/,/g, '');
    if (/^always$/i.test(text)) {
        return 'always';
    }
    return /^\d+(\.\d+)?\/\d+(\.\d+)?$/.test(text) ? text : null;
};

const share = (frequency: string): number => {
    const [over, under] = frequency.split('/').map(Number);
    return over / under;
};

export interface OsrsDropReport {
    written: string[];
    // An NPC's level has no drops on the wiki
    noDrops: string[];
    // Several of the wiki's variants at the NPC's level, differing
    ambiguous: string[];
    // A drop whose rarity is words
    wordRarity: string[];
    // The main roll adds up past one: something read as main is not
    overOne: string[];
    // Items the wiki names that our cache does not have, and how often
    notInCache: Record<string, number>;
    handWritten: string[];
}

export interface OsrsDropPaths {
    npcsDir: string;
    npcRegistry: string;
    itemRegistry: string;
}

export const importOsrsDrops = (
    paths: OsrsDropPaths,
    dropRows: DropRow[],
    itemRows: ItemRow[],
    options: { write: boolean; hand: boolean; fetched: string },
): OsrsDropReport => {
    const report: OsrsDropReport = {
        written: [],
        noDrops: [],
        ambiguous: [],
        wordRarity: [],
        overOne: [],
        notInCache: {},
        handWritten: [],
    };
    const ourItems: Record<string, number> = JSON.parse(readFileSync(paths.itemRegistry, 'utf8')).ids;
    // Our key by id, its plain key over a numbered variant's, and the noted key of an item by its unnoted id
    const keyById = new Map<number, string>();
    for (const [key, id] of Object.entries(ourItems)) {
        const known = keyById.get(id);
        if (!known || (/:\w+$/.test(known) && !/:\w+$/.test(key))) {
            keyById.set(id, key);
        }
    }
    const npcIds: Record<string, number> = JSON.parse(readFileSync(paths.npcRegistry, 'utf8')).ids;
    // The OSRS ids of each item name, as its infoboxes list them
    const idsByName = new Map<string, number[]>();
    for (const row of itemRows) {
        const name = row.item_name?.toLowerCase();
        if (!name) continue;
        idsByName.set(name, [...(idsByName.get(name) ?? []), ...(row.item_id ?? []).map(Number).filter(Number.isFinite)]);
    }
    const itemKey = (name: string, noted: boolean): string | undefined => {
        if (DEMON_ASHES.test(name)) {
            return 'rs:ashes';
        }
        const shaped = SHAPED_ITEMS[name.toLowerCase()];
        if (shaped) {
            return shaped;
        }
        for (const id of idsByName.get(name.toLowerCase()) ?? []) {
            const key = keyById.get(id);
            if (key && !/:noted$/.test(key)) {
                return noted ? (ourItems[`${key}:noted`] !== undefined ? `${key}:noted` : undefined) : key;
            }
        }
        return undefined;
    };
    // The wiki's drops by page name
    const byPage = new Map<string, Drop[]>();
    for (const row of dropRows) {
        const drop = JSON.parse(row.drop_json) as Drop;
        const page = row.page_name.toLowerCase();
        byPage.set(page, [...(byPage.get(page) ?? []), drop]);
    }

    const tableFor = (name: string, level: number | undefined, key: string): { drops: DropTable[]; source: string } | null => {
        // Kills only (a page lists pickpocketing too), at the NPC's level: a row may name several levels
        const rows = (byPage.get(name.toLowerCase()) ?? []).filter(
            drop =>
                (drop['Drop type'] ?? 'combat') === 'combat' &&
                (level === undefined || String(drop['Drop level']).split(',').map(Number).includes(level)),
        );
        if (rows.length === 0) {
            report.noDrops.push(`${key} (${name} ${level})`);
            return null;
        }
        // One variant: the only one, or else the standard one, if the others differ only by place
        const variants = [...new Set(rows.map(drop => drop['Dropped from']))];
        // (Regular, Standard, or no name), or the members' one on our members world; any other split is reported
        const chosen =
            variants.length === 1
                ? variants[0]
                : (variants.find(variant => /#(standard|regular)$/i.test(variant) || !variant.includes('#')) ??
                  variants.find(variant => variant === SECTIONS[key]) ??
                  variants.find(variant => /#members-only$/i.test(variant)) ??
                  null);
        if (!chosen) {
            report.ambiguous.push(`${key} (${name} ${level}: ${variants.join(' / ')})`);
            return null;
        }
        // A page with a section for the level ("#Level 90") and rows its levels share: both, the shared ones once, though the
        // page lists them again for each level
        const ofLevel = chosen.includes('#')
            ? undefined
            : variants.find(variant => variant === (SECTIONS[key] ?? `${chosen}#Level ${level}`));
        const shared = new Set<string>();
        const chosenRows = rows.filter(row => {
            if (row['Dropped from'] !== chosen) return row['Dropped from'] === ofLevel;
            const same = JSON.stringify(row);
            if (!ofLevel || !shared.has(same)) {
                shared.add(same);
                return true;
            }
            return false;
        });
        const drops: DropTable[] = [];
        const notInCache = new Set<string>();
        const unnamed = new Set<string>();
        let clues = false;
        let pouches = false;
        let freeOnly = false;
        const leftOut = new Set<string>();
        let approximate = false;
        let rolls = 1;
        for (const drop of chosenRows) {
            const item = drop['Dropped item'];
            if (/^nothing$/i.test(item)) continue;
            // Ours is a members world: a drop the wiki marks free-to-play only does not come
            if (/free-to-play-only/i.test(drop['Name Notes'] ?? '')) {
                freeOnly = true;
                continue;
            }
            if (CLUE.test(item)) {
                clues = true;
                continue;
            }
            if (CLUE_KEY.test(item)) {
                leftOut.add('its clue key left out: it drops only for who carries the clue that asks for it (locks.ts)');
                continue;
            }
            if (POUCH.test(item)) {
                pouches = true;
                continue;
            }
            const quest = QUEST_DROPS[`${chosen.toLowerCase()}|${item.toLowerCase()}`];
            if (quest) {
                leftOut.add(quest);
                continue;
            }
            if (LATER.test(item)) {
                leftOut.add('its energy potions left out: in October 2006 none did (tip.it)');
                continue;
            }
            if (WISH_LIST.has(item.toLowerCase())) {
                leftOut.add(`its ${item} left out: it drops only for Rag and Bone Man`);
                continue;
            }
            if (QUEST_ITEMS[item.toLowerCase()]) {
                leftOut.add(`its ${item} left out: ${QUEST_ITEMS[item.toLowerCase()]}`);
                continue;
            }
            if (OTHERS_BONES[key] === item.toLowerCase()) continue;
            if (BONES_ONLY.test(key) && drop.Rarity === 'Always' && item !== 'Bones') {
                leftOut.add('its outfit left out: in October 2006 it left bones (tip.it)');
                continue;
            }
            if (DEMON_ASHES.test(item)) {
                leftOut.add(`plain ashes, which its ${item} replaced on 16 June 2021`);
            }
            const frequency = frequencyOf(drop.Rarity);
            if (!frequency) {
                report.wordRarity.push(`${key} (${chosen}: ${item} "${drop.Rarity}")`);
                return null;
            }
            const noted = /noted/i.test(drop['Drop Quantity']);
            const found = itemKey(item, noted);
            if (!found) {
                // Ids the wiki gives that our cache lacks, or no ids at all: a name the wiki gives only to its drop
                // lines (a quest's "Key (magenta)"), which cannot be matched by id
                (idsByName.has(item.toLowerCase()) ? notInCache : unnamed).add(item);
                report.notInCache[item] = (report.notInCache[item] ?? 0) + 1;
                continue;
            }
            approximate ||= drop.Approx === true;
            rolls = Math.max(rolls, Number(drop.Rolls) || 1);
            const least = Number(String(drop['Quantity Low']).replace(/,/g, '')) || 1;
            const most = Number(String(drop['Quantity High']).replace(/,/g, '')) || least;
            drops.push({
                itemKey: found,
                frequency,
                amount: least,
                ...(most > least ? { amountMax: most } : {}),
                ...(frequency === 'always' || TERTIARY.test(item) ? {} : { group: 'main' }),
            });
        }
        const main = drops.filter(drop => drop.group === 'main').reduce((sum, drop) => sum + share(drop.frequency), 0);
        // The wiki's rates are rounded (1/26.9), so a whole table may add up a little past one
        if (main > 1.01) {
            report.overOne.push(`${key} (${chosen}: ${main.toFixed(3)})`);
            return null;
        }
        // A monster that rolls its main table more than once
        for (let roll = 2; roll <= rolls; roll++) {
            drops.push(...drops.filter(drop => drop.group === 'main').map(drop => ({ ...drop, group: `main${roll}` })));
        }
        const source = [
            `${OWN_SOURCE}${chosen}" drops (bucket dropsline, fetched ${options.fetched}), matched by name and level ${level}`,
            'the herb, gem and rare drop tables flattened into one main roll at their overall rates',
            ...(rolls > 1 ? [`its main roll made ${rolls} times`] : []),
            ...(approximate ? ['some rates the wiki marks approximate'] : []),
            ...(clues ? ["its clue scrolls left out: who has one is set by tip.it's pages of October 2006"] : []),
            ...(pouches ? ['its pouches left out: they drop by a rule and a rate of their own (abyss-pouch-drops.plugin.ts)'] : []),
            ...(freeOnly ? ['its free-to-play-only drops left out: ours is a members world'] : []),
            ...leftOut,
            ...(notInCache.size ? [`left out, not in the 435 cache: ${[...notInCache].join(', ')}`] : []),
            ...(unnamed.size ? [`left out, no item id on the wiki to match by: ${[...unnamed].join(', ')}`] : []),
        ].join('; ');
        return { drops, source };
    };

    const presets: NpcPresetConfiguration = {};
    for (const file of walk(paths.npcsDir, '.json')) {
        Object.assign(presets, (JSON.parse(readFileSync(file, 'utf8')) as { presets?: NpcPresetConfiguration }).presets ?? {});
    }
    for (const file of walk(paths.npcsDir, '.json')) {
        const imported = relative(paths.npcsDir, file).startsWith('imported');
        const entries = JSON.parse(readFileSync(file, 'utf8')) as Record<string, Record<string, unknown>>;
        let changed = false;
        // The table for an NPC, read as its config resolves (a variation over its parent), or null to leave it
        const consider = (
            key: string,
            resolved: Record<string, unknown>,
            inherited: unknown,
        ): { drops: DropTable[]; source: string } | null => {
            const cache = resolved.cache as { name?: string; combat_level?: number } | undefined;
            // As its config resolves through its presets: whether it fights, and the table it drops by
            const full = resolveNpcExtends(resolved as never, presets) as unknown as Record<string, unknown>;
            const table = resolved.drop_table ?? inherited ?? full.drop_table;
            const source = resolved.drop_source;
            // This import's own table is written again; another's, or one written by hand, is kept
            const own = typeof source === 'string' && source.startsWith(OWN_SOURCE);
            if (
                !cache?.name ||
                !(full.combat || full.killable) ||
                (source !== undefined && !own) ||
                (!own && Array.isArray(table) && table.length > 1)
            ) {
                return null;
            }
            if (npcIds[key] === undefined) return null;
            if (!imported && !options.hand) {
                report.handWritten.push(`${key} (${relative(paths.npcsDir, file)})`);
                return null;
            }
            // By OSRS's spelling where our 2006 cache spells the name otherwise
            const name = cache.name.toLowerCase();
            return tableFor(
                PAGES[key] ?? PLACED_PAGES[`${name}|${cache.combat_level}`] ?? OSRS_NAMES[name] ?? cache.name,
                cache.combat_level,
                key,
            );
        };
        const write = (key: string, target: Record<string, unknown>, found: { drops: DropTable[]; source: string } | null) => {
            if (!found) return;
            target.drop_table = found.drops;
            target.drop_source = found.source;
            report.written.push(key);
            changed = true;
        };
        for (const [key, entry] of Object.entries(entries)) {
            if (key === 'presets' || !entry) continue;
            write(key, entry, consider(key, entry, undefined));
            for (const variation of (entry.variations as (Record<string, unknown> & { suffix: string })[] | undefined) ?? []) {
                const variationKey = `${key}:${variation.suffix}`;
                // The variation's own drop_source decides, not its parent's
                write(
                    variationKey,
                    variation,
                    consider(variationKey, { ...entry, ...variation, drop_source: variation.drop_source }, entry.drop_table),
                );
            }
        }
        if (changed && options.write) {
            writeFileSync(file, `${JSON.stringify(entries, null, 4)}\n`);
        }
    }
    return report;
};

if (require.main === module) {
    void (async () => {
        const argument = (flag: string): string | undefined => {
            const index = process.argv.indexOf(flag);
            return index >= 0 ? process.argv[index + 1] : undefined;
        };
        const drops = argument('--drops');
        const items = argument('--items');
        if (!drops || !items) {
            process.stderr.write(
                'Usage: npcs:drops-osrs -- --drops <snapshot.json> --items <snapshot.json> [--fetch] [--write] [--hand]\n',
            );
            process.exit(1);
        }
        if (process.argv.includes('--fetch') || !existsSync(drops) || !existsSync(items)) {
            writeFileSync(drops, `${JSON.stringify({ fetched: new Date().toISOString().slice(0, 10), rows: await fetchDrops() })}\n`);
            writeFileSync(items, `${JSON.stringify({ rows: await fetchItems() })}\n`);
        }
        const dropSnapshot = JSON.parse(readFileSync(drops, 'utf8')) as { fetched: string; rows: DropRow[] };
        const itemSnapshot = JSON.parse(readFileSync(items, 'utf8')) as { rows: ItemRow[] };
        const report = importOsrsDrops(
            {
                npcsDir: join('data', 'config', 'npcs'),
                npcRegistry: join('data', 'config', 'npc-registry.json'),
                itemRegistry: join('data', 'config', 'item-registry.json'),
            },
            dropSnapshot.rows,
            itemSnapshot.rows,
            { write: process.argv.includes('--write'), hand: process.argv.includes('--hand'), fetched: dropSnapshot.fetched },
        );
        process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    })();
}
