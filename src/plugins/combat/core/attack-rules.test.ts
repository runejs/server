import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { attackRefused, setAttackRule } from './attack-rules';

describe('attack rules', () => {
    const said: string[] = [];
    const player = { sendMessage: (text: string) => said.push(text) } as unknown as Player;
    const target = {} as Actor;

    beforeEach(() => {
        said.length = 0;
        setAttackRule('test', (_player, _target, means) => (means === 'magic' ? undefined : 'Only magic here.'));
    });

    afterEach(() => {
        setAttackRule('test', () => undefined);
    });

    it('lets an attack the rules allow be', () => {
        expect(attackRefused(player, target, 'magic')).toBe(false);
        expect(said).toEqual([]);
    });

    it('refuses one a rule refuses, with its message', () => {
        expect(attackRefused(player, target, 'other')).toBe(true);
        expect(said).toEqual(['Only magic here.']);
    });

    it('refuses without a word when asked to be quiet', () => {
        expect(attackRefused(player, target, 'other', true)).toBe(true);
        expect(said).toEqual([]);
    });

    it('keeps one rule per name, the latest', () => {
        setAttackRule('test', () => 'Replaced.');
        attackRefused(player, target, 'magic');
        expect(said).toEqual(['Replaced.']);
    });
});
