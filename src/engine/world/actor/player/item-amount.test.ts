import { Subject } from 'rxjs';
import { MAX_STACK, amountOptions, withItemAmount } from './item-amount';
import type { Player } from './player';

describe('the amount an item option means', () => {
    const asked = () => {
        const numericInputEvent = new Subject<number>();
        const interrupted$ = new Subject<string>();
        const showNumberInputDialogue = jest.fn();
        const player = { numericInputEvent, interrupted$, outgoingPackets: { showNumberInputDialogue } } as unknown as Player;
        const moved: number[] = [];
        return {
            moved,
            showNumberInputDialogue,
            type: (amount: number) => numericInputEvent.next(amount),
            // As the item packet does: the click interrupts, then its handler runs
            choose: (option: string) => {
                interrupted$.next('item');
                withItemAmount(player, option, amount => moved.push(amount));
            },
            walk: () => interrupted$.next('movement'),
        };
    };

    it('names every option of a screen', () => {
        expect(amountOptions('deposit').sort()).toEqual(['deposit-1', 'deposit-10', 'deposit-5', 'deposit-all', 'deposit-x']);
    });

    it('is the number named, and everything on All, without asking', () => {
        const who = asked();
        ['deposit-1', 'deposit-5', 'deposit-10', 'deposit-all'].forEach(who.choose);
        expect(who.moved).toEqual([1, 5, 10, MAX_STACK]);
        expect(who.showNumberInputDialogue).not.toHaveBeenCalled();
    });

    it('is what the player types on X, once', () => {
        const who = asked();
        who.choose('withdraw-x');
        expect(who.moved).toEqual([]);
        expect(who.showNumberInputDialogue).toHaveBeenCalledTimes(1);
        who.type(37);
        who.type(12);
        expect(who.moved).toEqual([37]);
    });

    it('moves nothing on 0', () => {
        const who = asked();
        who.choose('withdraw-x');
        who.type(0);
        expect(who.moved).toEqual([]);
    });

    it('is dropped when the player does something else first', () => {
        const who = asked();
        who.choose('offer-x');
        who.walk();
        who.type(5);
        expect(who.moved).toEqual([]);
    });

    it('counts one answer once, however often X was chosen', () => {
        const who = asked();
        who.choose('offer-x');
        who.choose('offer-x');
        who.type(5);
        expect(who.moved).toEqual([5]);
    });
});
