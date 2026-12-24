export const newId = () => crypto.randomUUID();

/** Same recurring cost and date, same ID: the entry can be created twice without doubling. */
export const recurringEntryId = (recurringId: string, date: string) => `${recurringId}:${date}`;
