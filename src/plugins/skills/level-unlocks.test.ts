import { readFileSync } from 'fs';
import { gameId } from '@engine/config/item-keys';
import * as cooking from '../../../data/config/cooking.json';
import * as crafting from '../../../data/config/crafting.json';
import * as fletching from '../../../data/config/fletching.json';
import data from '../../../data/config/level-unlocks.json';
import type { Unlock } from './level-up-dialogue.plugin';
import { runeMultiplier } from './runecrafting/runecrafting-constants';
import { metals, products } from './smithing/forging-constants';

const unlocks = Object.entries(data as unknown as Record<string, Record<string, Unlock>>).filter(([skill]) => /^[a-z]+$/.test(skill));
const boxes = unlocks.flatMap(([skill, levels]) => Object.entries(levels).map(([level, box]) => ({ skill, level: Number(level), box })));
/** The skill's farewell at 99 opens nothing. */
const opens = ({ skill, level }: { skill: string; level: number }): boolean => !(skill === 'slayer' && level === 99);

/** The level our own rules make a thing at, by skill and item. */
const madeAt = ((): Map<string, number> => {
    const levels = new Map<string, number>();
    for (const product of Object.values(products)) {
        for (const metal of metals) {
            const key = product.keys[metal];
            if (key && product.levels[metal]) {
                levels.set(`smithing ${key}`, product.levels[metal]);
            }
        }
    }
    for (const { product, level } of [...crafting.leather.rows, ...crafting.jewellery.rows.flatMap(({ items }) => items)]) {
        levels.set(`crafting ${product}`, level);
    }
    for (const { cut, level } of crafting.gems) {
        levels.set(`crafting ${cut}`, level);
    }
    for (const { product, level } of fletching.stringing) {
        levels.set(`fletching ${product}`, level);
    }
    for (const { cooked, level } of Object.values(cooking.items) as { cooked: string; level: number }[]) {
        levels.set(`cooking ${cooked}`, level);
    }
    return levels;
})();

describe('what a level opens', () => {
    it('is there for the nineteen skills that open something', () => {
        expect(unlocks.map(([skill]) => skill)).toHaveLength(19);
        expect(boxes.length).toBeGreaterThan(400);
    });

    it('comes with the second jingle, at every level that has it and no other', () => {
        const { levelUp } = JSON.parse(readFileSync('data/config/music/jingles.json', 'utf8')) as {
            levelUp: Record<string, { unlockJingle?: string; unlockLevels?: number[] }>;
        };
        for (const [skill, { unlockJingle, unlockLevels }] of Object.entries(levelUp)) {
            // The Ancient Magicks' boxes come to some players only, and the recordings have the first jingle there.
            // Agility has one jingle for both. Farming's and Construction's lists have levels whose boxes no source gives
            if (!unlockJingle || skill === 'farming' || skill === 'construction') {
                continue;
            }
            const levels = boxes.filter(each => each.skill === skill && opens(each) && !each.box.book).map(({ level }) => level);
            expect([skill, levels]).toEqual([skill, unlockLevels]);
        }
    });

    it('is pictured with items we have, and closes the colours it opens', () => {
        for (const { box } of boxes) {
            for (const item of [box.item, box.second]) {
                expect(item === undefined || gameId(item) > 0).toBe(true);
            }
            expect(box.text.replace(/<col=000080>[^<]+<\/col>/g, '')).not.toMatch(/[<>@|]/);
            expect(box.item || !box.second).toBeTruthy();
        }
    });

    it('is what our own rules let the player make then', () => {
        const compared = boxes.flatMap(({ skill, level, box }) =>
            [box.item, box.second].flatMap(item => {
                const made = madeAt.get(`${skill} ${item}`);
                return made === undefined ? [] : [{ what: `${skill} ${item}`, level, made }];
            }),
        );
        expect(compared.length).toBeGreaterThan(150);
        expect(compared.filter(({ level, made }) => level !== made)).toEqual([]);
    });

    it('counts the runes a crafter gets from that level on, as the wiki had them on 31 October 2006', () => {
        const more = boxes
            .filter(({ skill }) => skill === 'runecrafting')
            .flatMap(({ level, box }) =>
                [...box.text.matchAll(/receive (\d+) <col=000080>(\w+) Runes/g)].map(([, count, rune]) => ({
                    level,
                    count: Number(count),
                    rune,
                })),
            );
        expect(more.length).toBeGreaterThan(25);
        for (const { level, count, rune } of more) {
            const id = gameId(`rs:${rune.toLowerCase()}_rune`);
            expect([rune, level, runeMultiplier(id, level - 1), runeMultiplier(id, level)]).toEqual([rune, level, count - 1, count]);
        }
    });
});

describe('the skill guides', () => {
    it.each(['smithing', 'crafting', 'fletching', 'cooking'])('give the levels our own rules have: %s', skill => {
        const { sub_guides: tabs } = JSON.parse(readFileSync(`${__dirname}/skill-guides/${skill}.json`, 'utf8')) as {
            sub_guides: { lines: { item?: string; level: number }[] }[];
        };
        const wrong = tabs
            .flatMap(({ lines }) => lines)
            .map(({ item, level }) => ({ item, level, made: madeAt.get(`${skill} ${item}`) }))
            .filter(({ level, made }) => made !== undefined && made !== level);
        expect(wrong).toEqual([]);
    });
});
