/** Single drizzle-orm instance for consumers — avoids duplicate type identities across packages. */
export {
  eq,
  and,
  or,
  ne,
  gt,
  gte,
  lt,
  lte,
  isNull,
  isNotNull,
  sql,
  inArray,
  notInArray,
  desc,
  asc,
} from "drizzle-orm";
export { alias } from "drizzle-orm/pg-core";
