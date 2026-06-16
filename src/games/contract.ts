/**
 * GameContract — interface that every game must implement to work with Launcher.
 */
export interface GameMeta {
    id: string;
    name: string;
    icon: string;
    desc: string;
}

export interface GameContract {
    /** Static metadata required by Launcher */
    readonly meta: GameMeta;

    /** Called when the game is selected. Must start the game loop. */
    start(): void;

    /** Called when navigating back to menu. Must clean up all resources. */
    destroy(): void;

    /** Optional: handle keyboard events (forwarded from Launcher) */
    handleKeyDown?(e: KeyboardEvent): void;
}
