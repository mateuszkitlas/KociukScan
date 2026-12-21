// When a Select's list takes a phone's whole screen (ui/Select.tsx): a search field (its keyboard needs the screen)
// or more options than fit under the field in the screen's lower half. Pure, for the unit tests.

/** at most this many rows (about 44 px each, ~350 px) drop down under the field on a phone */
export const SELECT_SHORT_LIST = 8;

export const selectFullOnPhone = (rows: number, search: boolean) => search || rows > SELECT_SHORT_LIST;
