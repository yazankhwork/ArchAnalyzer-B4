/**
 * Everything that crosses a contract can be written as JSON and read back unchanged.
 * Therefore: no `undefined`, dates, maps or functions, and no NaN or Infinity.
 * An absent field value is always written as `null`. Only an open record such as `facts` leaves an entry out.
 * The order of the keys in an object has no meaning, because a database may change it.
 */
export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
