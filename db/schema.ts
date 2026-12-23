import { sqliteTable, text, integer, index } from "drizzle-orm/sqlite-core";
import type { Audit } from "../lib/model";

export const audits = sqliteTable(
  "audits",
  {
    id: text("id").primaryKey(),
    owner: text("owner").notNull(),
    url: text("url").notNull(),
    time: integer("time").notNull(),
    data: text("data", { mode: "json" }).$type<Audit>().notNull(),
  },
  (t) => [index("by_user_time").on(t.owner, t.time)],
);

export const plans = sqliteTable("plans", {
  owner: text("owner").primaryKey(),
  items: text("items", { mode: "json" })
    .$type<Record<string, string>>()
    .notNull(),
});

export const usage = sqliteTable("usage", {
  scope: text("scope").primaryKey(),
  period: integer("period").notNull(),
  requests: integer("requests").notNull(),
});
