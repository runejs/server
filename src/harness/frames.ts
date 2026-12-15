import { mkdirSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import type { PlayerChannel } from './player';

/**
 * One saved frame and what a reviewer should see in it.
 */
export interface FrameNote {
    /** The file's name in the folder. */
    file: string;
    /** The cutscene clock's tick, or the scene's own when it is not in a cutscene. */
    tick: number;
    /** What the frame should show, in words a reviewer can check against the picture. */
    shows: string;
}

/**
 * Saves a numbered sequence of frames from a scene, with a `manifest.json` that says what each should show, for a
 * frame review (rune-js-gpu-render's `framereview.py` orders frames by the last number in their names).
 *
 * Off unless `RUNEJS_RECORD_FRAMES=1`, so the scene suite stays fast; then frames land in
 * `.harness/cutscenes/<name>/<timestamp>/`.
 */
export class FrameRecorder {
    public readonly enabled = process.env.RUNEJS_RECORD_FRAMES === '1';
    public readonly dir: string;
    private readonly notes: FrameNote[] = [];

    public constructor(
        private readonly name: string,
        private readonly about: string,
    ) {
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        this.dir = resolve('.harness', 'cutscenes', name, stamp);
    }

    /**
     * Saves the client's current frame as the next in the sequence. Does nothing while recording is off.
     */
    public async capture(player: PlayerChannel, tick: number, shows: string): Promise<void> {
        if (!this.enabled) {
            return;
        }
        if (this.notes.length === 0) {
            mkdirSync(this.dir, { recursive: true });
        }
        const file = `frame-${String(this.notes.length + 1).padStart(4, '0')}.png`;
        await player.screenshot(join(this.dir, file));
        this.notes.push({ file, tick, shows });
    }

    /**
     * Writes the manifest. Returns the folder, or null while recording is off.
     */
    public finish(): string | null {
        if (!this.enabled || this.notes.length === 0) {
            return null;
        }
        writeFileSync(
            join(this.dir, 'manifest.json'),
            JSON.stringify({ scene: this.name, about: this.about, frames: this.notes }, null, 2),
        );
        return this.dir;
    }
}
