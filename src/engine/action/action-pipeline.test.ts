import { ActionPipeline } from './action-pipeline';
import { PASS } from './hook/action-hook';

/** A pipe handing back fixed hooks, under an action type of its own. */
const run = async (hooks: object[]): Promise<void> => {
    ActionPipeline.register('item_interaction', () => ({ action: {}, hooks }) as never);
    await new ActionPipeline({} as never).call('item_interaction');
};

describe('the action pipeline', () => {
    it('runs only the first matching hook, as before', async () => {
        const ran: string[] = [];
        await run([{ handler: () => ran.push('first') }, { handler: () => ran.push('second') }]);
        expect(ran).toEqual(['first']);
    });

    it('hands the action on from a hook that may pass and passes', async () => {
        const ran: string[] = [];
        await run([
            {
                mayPass: true,
                handler: async () => {
                    ran.push('quest spot');
                    return PASS;
                },
            },
            { handler: () => ran.push('anywhere') },
        ]);
        expect(ran).toEqual(['quest spot', 'anywhere']);
    });

    it('stops at a hook that may pass but answers', async () => {
        const ran: string[] = [];
        await run([{ mayPass: true, handler: () => ran.push('quest spot') }, { handler: () => ran.push('anywhere') }]);
        expect(ran).toEqual(['quest spot']);
    });

    it('does not let a hook pass that was not declared to', async () => {
        const ran: string[] = [];
        await run([
            {
                handler: () => {
                    ran.push('first');
                    return PASS;
                },
            },
            { handler: () => ran.push('second') },
        ]);
        expect(ran).toEqual(['first']);
    });
});
