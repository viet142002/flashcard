// A dead picture link leaves nothing rather than a broken-image icon. Give the <img> a key so a new src starts visible.
export const hideBroken = (e: { currentTarget: HTMLImageElement }) => { e.currentTarget.hidden = true; };
