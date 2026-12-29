import { tabIndex } from '@engine/interface/interface-state';
import { setSpellbook } from '@plugins/combat/core/spellbook';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Fighter } from './util/cut-short';

/** The magic tab shows the book the player left with, and not the ordinary one that every login begins with. */
describe('The spellbook at login', () => {
    const [ORDINARY, ANCIENT] = [192, 193];

    let scene: Scene;
    let time: Lockstep;
    let hero: Fighter;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 193 });
        const at = { x: 3222, y: 3218, level: 0 };
        scene.placePlayer({ at });
        scene.placeSecondPlayer({ at });
        const begun = await scene.begin();
        ({ time } = begun);
        hero = new Fighter(scene, time, begun.second!);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it.each([
        ['ancient', ANCIENT],
        ['standard', ORDINARY],
    ] as const)(
        'is the %s one again',
        async (book, widget) => {
            setSpellbook(hero.player, book);
            await time.advance(1);
            await hero.isTakenOut();
            await hero.comesBack();
            expect(hero.player.sidebarWidget(tabIndex.spells)).toBe(widget);
        },
        300_000,
    );
});
