import { cutsceneProblems, stageBounds } from '@engine/world/actor/player/cutscene/problems';
import { BLUE_TRY_ON, BROWN_TRY_ON, ORANGE_TRY_ON } from './cutscenes';
import { Stage, goblinDiplomacyVarps, grubfootFor, GRUBFOOT } from './stages';
import { PlayerQuest } from '@engine/config/quest-config';

describe('Goblin Diplomacy', () => {
    it.each([
        ['the orange armour', ORANGE_TRY_ON],
        ['the blue armour', BLUE_TRY_ON],
        ['the brown armour', BROWN_TRY_ON],
    ])('Grubfoot trying on %s has no problems', (_name, cutscene) => {
        expect(cutsceneProblems(cutscene)).toEqual([]);
    });

    it('plays each try-on in the generals’ hut, on the ground floor', () => {
        for (const cutscene of [ORANGE_TRY_ON, BLUE_TRY_ON, BROWN_TRY_ON]) {
            expect(stageBounds(cutscene)).toMatchObject({ x: 2944, y: 3504, level: 0 });
        }
    });

    it('dresses Grubfoot as the 435 cache’s multi-NPC does for each stage', () => {
        // Children of NPC 4495 by varbit 2378: brown to 3, orange at 4, blue at 5, brown at 6
        const children = [GRUBFOOT.brown, GRUBFOOT.brown, GRUBFOOT.brown, GRUBFOOT.brown, GRUBFOOT.orange, GRUBFOOT.blue, GRUBFOOT.brown];
        for (const stage of [Stage.notStarted, Stage.wantsOrange, Stage.wantsBlue, Stage.wantsBrown]) {
            expect(grubfootFor(stage)).toBe(children[stage]);
        }
        expect(grubfootFor('complete')).toBe(children[6]);
    });

    it('keeps the stage and the searched crates in varp 62', () => {
        const quest = new PlayerQuest('rs:goblin_diplomacy');
        quest.progress = Stage.wantsBlue;
        quest.metadata.searchedCrates = [16559, 16561];
        expect(goblinDiplomacyVarps(quest, undefined as never)).toEqual([
            { varbit: 2378, value: 4 },
            { varbit: 2379, value: 1 },
            { varbit: 2380, value: 0 },
            { varbit: 2381, value: 1 },
        ]);
        quest.complete = true;
        quest.progress = 'complete';
        expect(goblinDiplomacyVarps(quest, undefined as never)[0]).toEqual({ varbit: 2378, value: 6 });
    });
});
