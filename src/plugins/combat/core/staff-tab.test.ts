import { Filestore } from '@runejs/filestore';
import { autocastLists, staffTab } from './autocast';
import { combatSpells } from './spells';

jest.mock('@engine/util/varbits', () => ({ setVarbit: jest.fn() }));

interface Child {
    parentId: number;
    type: number;
    hidden?: boolean;
    spriteId?: number;
    text?: string;
}

/** What the 435 cache has on the staff tab, against the layers combat-spells.json names. */
describe('the staff tab’s layers', () => {
    const tab = new Filestore('cache', { xteas: {} }).widgetStore.decodeWidget(90) as unknown as { children: Child[] };
    const { children } = tab;
    const within = (layer: number) => children.filter(child => child?.parentId === layer);
    const icon = (layer: number) => within(layer).find(child => child.spriteId !== undefined)?.spriteId;
    const hover = (layer: number) => within(layer).find(child => child.type === 8)?.text;
    /** Jagex left Smoke Blitz without a hover text on both buttons, and gave its name to Shadow Blitz. */
    const MISNAMED = ['rs:smoke_blitz', 'rs:shadow_blitz'];
    const plain = (text?: string) => text?.toLowerCase().replace(/\\n|\n/g, ' ');

    it('has one for every spell on a staff’s list', () => {
        const listed = autocastLists.flatMap(list => Object.values(list.buttons));
        expect(listed.filter(key => staffTab.layers[key] === undefined)).toEqual([]);
    });

    it.each(Object.entries(staffTab.layers))('%s is hidden until chosen, and carries its name on both buttons', (key, layer) => {
        const upper = layer + staffTab.upperLayers;
        const name = combatSpells.find(spell => spell.key === key)!.name.toLowerCase();
        expect([children[layer].hidden, children[upper].hidden]).toEqual([true, true]);
        expect(icon(layer)).toBeDefined();
        expect(icon(upper)).toBe(icon(layer));
        if (!MISNAMED.includes(key)) {
            expect(plain(hover(layer))).toBe(`${name} (magic xp)`);
            expect(plain(hover(upper))).toBe(`${name} (magic xp) (defence xp)`);
        }
    });

    it('shows the plain book until then', () => {
        expect([staffTab.book, staffTab.book + staffTab.upperLayers].map(layer => children[layer].hidden)).toEqual([false, false]);
        expect([staffTab.text, staffTab.upperText].map(child => children[child].text)).toEqual(['Spell', 'Spell']);
    });
});
