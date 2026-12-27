import { widgets } from '@engine/config/config-handler';
import { defaultPlayerTabWidgets } from '@engine/world/actor/player/player';
import { tabIndex } from './interface-state';

describe('the side tabs', () => {
    it('are known by the numbers the client has them in', () => {
        const filled = defaultPlayerTabWidgets();
        expect(Object.fromEntries(Object.entries(tabIndex).map(([name, tab]) => [name, filled[tab]]))).toEqual({
            // Filled by the weapon
            combat: -1,
            skills: widgets.skillsTab,
            quests: widgets.questTab,
            inventory: widgets.inventory.widgetId,
            equipment: widgets.equipment.widgetId,
            prayers: widgets.prayerTab,
            spells: widgets.standardSpellbookTab,
            friends: widgets.friendsList,
            ignores: widgets.ignoreList,
            logout: widgets.logoutTab,
            settings: widgets.settingsTab,
            emotes: widgets.emotesTab,
            music: widgets.musicPlayerTab,
        });
    });
});
