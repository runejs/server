import { setVarbit } from '@engine/util/varbits';
import type { Player } from '@engine/world/actor/player/player';
import attackStyles from './attack-styles.plugin';
import autocast from './autocast.plugin';
import { createCombatActor } from './core/_testing';
import { isAutocasting } from './core/autocast';
import { playerMagicRoll } from './core/rolls';

const STAFF = { name: 'Staff of fire', key: 'rs:staff_of_fire', equipmentData: { weaponInfo: { style: 'magical_staff' } } };
const SWORD = { name: 'Bronze sword', key: 'rs:bronze_sword', equipmentData: { weaponInfo: { style: 'dagger' } } };

jest.mock('@engine/config/config-handler', () => ({
    findItem: jest.fn((id: number) => (id === 1 ? STAFF : SWORD)),
    onItemChanged: jest.fn(),
}));
jest.mock('@engine/world', () => ({ activeWorld: null }));
jest.mock('@engine/util/varbits', () => ({ setVarbit: jest.fn() }));
jest.mock('@server/game/game-server', () => ({ serverConfig: {} }));
jest.mock('./core/specials', () => ({ showSpecialBar: jest.fn(), toggleSpecial: jest.fn() }));

const TAB = 90;
const LIST = 319;
const FOCUS = 3;
const DEFENSIVE_SPELL = 4;
const SPELL = 5;
const FIRE_STRIKE = 3;

/** What the client makes of the varp and the varbit: whether each of widget 90's two Spell buttons is lit. */
const lit = (player: Player): { upper: boolean; lower: boolean } => {
    const varbit = jest.mocked(setVarbit).mock.lastCall?.[2] ?? 0;
    return { upper: varbit === 1, lower: player.settings.attackStyle + varbit === 3 };
};

describe('the staff tab', () => {
    let player: Player;
    let wields: number;
    const press = (plugin: typeof autocast, widgetId: number, buttonId: number): void => {
        const hook = plugin.hooks!.find(({ type }) => type === 'button') as unknown as { handler: (action: object) => void };
        hook.handler({ player, widgetId, buttonId });
    };
    const chooseSpell = (button: number): void => {
        press(attackStyles, TAB, button);
        press(autocast, LIST, FIRE_STRIKE);
    };

    beforeEach(() => {
        wields = 1;
        const { actor } = createCombatActor('player');
        actor.skills.setLevel('magic', 99);
        player = Object.assign(actor, {
            getEquippedItem: () => ({ itemId: wields, amount: 1 }),
            modifyWidget: jest.fn(),
            setSidebarWidget: jest.fn(),
            hasItemInInventory: () => true,
            inventory: { amount: () => 1000, amountInStack: () => 1000, has: () => true, items: [] },
            equipment: { items: [] },
        }) as unknown as Player;
        Object.assign(player.outgoingPackets, { updateWidgetString: jest.fn() });
    });

    it('lights the lower Spell button for a spell chosen there, and trains Magic alone', () => {
        chooseSpell(SPELL);
        expect(isAutocasting(player)).toBe(true);
        expect(lit(player)).toEqual({ upper: false, lower: true });
        expect(playerMagicRoll(player, 8).stance).toBe('autocast');
    });

    it('lights the upper, defensive one for a spell chosen there, and trains Defence too', () => {
        chooseSpell(DEFENSIVE_SPELL);
        expect(isAutocasting(player)).toBe(true);
        expect(lit(player)).toEqual({ upper: true, lower: false });
        expect(playerMagicRoll(player, 8).stance).toBe('defensive');
    });

    it('goes from one to the other and back', () => {
        chooseSpell(DEFENSIVE_SPELL);
        chooseSpell(SPELL);
        expect(lit(player)).toEqual({ upper: false, lower: true });
        chooseSpell(DEFENSIVE_SPELL);
        expect(lit(player)).toEqual({ upper: true, lower: false });
    });

    it('lights neither once Focus is chosen after defensive casting', () => {
        chooseSpell(DEFENSIVE_SPELL);
        press(attackStyles, TAB, FOCUS);
        expect(isAutocasting(player)).toBe(false);
        expect(lit(player)).toEqual({ upper: false, lower: false });
    });

    it('casts defensively no more once the staff is put down', () => {
        chooseSpell(DEFENSIVE_SPELL);
        wields = 2;
        const hook = attackStyles.hooks!.find(({ type }) => type === 'equipment_change') as unknown as {
            handler: (action: object) => void;
        };
        hook.handler({ player, equipmentSlot: 'main_hand' });
        expect(isAutocasting(player)).toBe(false);
        expect(lit(player).upper).toBe(false);
    });
});
