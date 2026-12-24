export const tagName = (tag: string) => tag.charAt(0).toUpperCase() + tag.slice(1);

/** Tags start with a capital letter, and "repair" and "Repair" are the same one. */
export const tidyTags = (tags: string[]) => [...new Set(tags.map(tagName))];
