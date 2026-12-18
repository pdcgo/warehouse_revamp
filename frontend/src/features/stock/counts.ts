// The quantity box lets "1.5" be typed: it counts for nothing here, and the form says so beside its button.
export const isWhole = (typed: string) => /^\d*$/.test(typed);
export const units = (typed: string) => (isWhole(typed) ? Number(typed) : 0);
