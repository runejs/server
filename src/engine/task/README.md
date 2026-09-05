# Task system

World-level work that runs on the tick: the world's `TaskScheduler` ticks every registered `Task` once per
world tick, before any actor is processed. Autosave is the one user.

Anything an actor does over time belongs on the actor's tick queue (`src/engine/world/actor/tick-queue.ts`,
specified in `src/engine/world/actor/docs/queue.md`), and walking to a target before acting on it belongs to the
actor's interaction (`src/engine/world/actor/interaction.ts`). See `TIMING-PIPELINES-PROPOSAL.md` at the
repository root for why.

## Scheduling a task

```ts
class MyTask extends Task {
    public constructor() {
        super({ interval: 2 });
    }

    public execute(): void {
        console.log('2 ticks');
    }
}

activeWorld.enqueueTask(new MyTask());
```

Every two world ticks, `execute` runs.

## Task configuration

- `interval`: ticks between executions, default `1`.
- `immediate`: run on the first tick after being added rather than after one interval, default `false`.
- `repeat`: keep running until `this.stop()` is called, default `true`; otherwise run once.
- `stackType` and `stackGroup`: a task with `TaskStackType.NEVER` stops every other task in its `stackGroup` when
  it is enqueued; `TaskStackType.STACK` (the default) runs alongside them.
