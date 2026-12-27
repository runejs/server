import { Quest } from '@engine/world/actor/player/quest';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { staggersAbout } from './round';
import { AS_SEEN, QUEST_ID, SKIPPY, Stage, skippyVarps } from './stages';
import { sobersUp, talkToSkippy, useOnSkippy } from './talk';

export default {
    pluginId: 'rs:skippy_and_the_mogres_quest',
    quests: [
        // A miniquest: no line in the quest tab, no points, no scroll
        new Quest({
            id: QUEST_ID,
            name: 'Skippy and the Mogres',
            points: 0,
            journalHandler: {},
            varps: skippyVarps,
            stages: Object.values(Stage),
            onComplete: {},
        }),
    ],
    hooks: [
        { type: 'npc_init', npcs: SKIPPY, handler: staggersAbout },
        ...classicTalkHooks(AS_SEEN, QUEST_ID, talkToSkippy),
        { type: 'npc_interaction', npcs: AS_SEEN, options: 'sober-up', walkTo: true, handler: sobersUp },
        { type: 'item_on_npc', npcs: AS_SEEN, walkTo: true, handler: useOnSkippy },
    ],
};
