import { readFileSync, readdirSync } from 'fs';
import type { Player } from '@engine/world/actor/player/player';
import { logger } from '@runejs/common';
import { loadSkillGuideConfigurations } from './skill-guide-config';
import { GUIDE_ROWS, guideHandler, subGuideHandler } from './skill-guides.plugin';

jest.mock('@engine/config/config-handler', () => ({
    widgets: { skillGuide: 308, skillsTab: 320 },
    findItem: () => ({ gameId: 1 }),
}));

/** The sidebar's tabs, by the child a click on each sends (skill-guides.plugin.ts). */
const TABS = [131, 108, 109, 112, 122, 125, 128, 143, 146, 149, 159, 162, 165];

const guides = readdirSync(__dirname)
    .filter(file => file.endsWith('.json'))
    .map(
        file =>
            JSON.parse(readFileSync(`${__dirname}/${file}`, 'utf8')) as {
                id: number;
                name: string;
                sub_guides: { name: string; lines: { item?: string; level: number | string; text: string }[] }[];
            },
    );

const itemIds: Record<string, number> = JSON.parse(readFileSync('data/config/item-registry.json', 'utf8')).ids;
const lines = guides.flatMap(guide =>
    guide.sub_guides.flatMap(sub => sub.lines.map(line => ({ guide: guide.name, tab: sub.name, ...line }))),
);

describe('the skill guides', () => {
    it('name only items there are: another key would leave the line without its icon', () => {
        const unknown = lines.filter(({ item }) => item !== undefined && !(item in itemIds) && !(`${item}:0` in itemIds));
        expect(unknown).toEqual([]);
    });

    it('have a row for each line: a third line of text would be drawn over the next row', () => {
        expect(lines.filter(({ text }) => text.split('\\n').length > 2)).toEqual([]);
    });

    it('are read without a word in the log: no file of code is taken for a guide', async () => {
        const errors = jest.spyOn(logger, 'error').mockImplementation(() => undefined);
        expect(await loadSkillGuideConfigurations(__dirname)).toHaveLength(guides.length);
        expect(errors.mock.calls).toEqual([]);
        errors.mockRestore();
    });

    it.each(guides.flatMap(guide => guide.sub_guides.map((sub, tab) => [guide.name, sub.name, guide, tab] as const)))(
        '%s opens its tab %s, with a line in each row it fills',
        async (_name, _tabName, guide, tab) => {
            const texts = new Map<number, string>();
            const icons: (number | null)[][] = [];
            const player = {
                metadata: {},
                modifyWidget: (_widget: number, { childId, text }: { childId: number; text?: string }) =>
                    text !== undefined && texts.set(childId, text),
                outgoingPackets: { sendUpdateAllWidgetItemsById: (_widget: unknown, items: (number | null)[]) => icons.push(items) },
                interfaceState: { openWidget: () => undefined },
            } as unknown as Player;
            await guideHandler({ player, buttonId: guide.id } as never);
            await subGuideHandler({ player, childId: TABS[tab] } as never);

            const { name, lines } = guide.sub_guides[tab];
            expect(texts.get(1)).toBe(`${guide.name} - ${name}`);
            const rows = Array.from({ length: GUIDE_ROWS }, (_, row) => texts.get(45 + row));
            expect(rows).toEqual(Array.from({ length: GUIDE_ROWS }, (_, row) => lines[row]?.text ?? ''));
            expect(icons.at(-1)).toHaveLength(GUIDE_ROWS);
        },
    );
});
