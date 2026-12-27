import * as notBuilt from '@plugins/quests/quests-not-built.json';

describe('Sophanem', () => {
    it("has its gate open to all only for as long as there is no Icthlarin's Little Helper", () => {
        // Built? Then sophanem.plugin.ts must keep out whoever has not begun it, and this must test that instead (PP-10)
        expect(JSON.stringify(notBuilt)).toContain('rs:icthlarins_little_helper');
    });
});
