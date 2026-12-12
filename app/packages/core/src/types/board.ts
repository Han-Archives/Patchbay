import { z } from "zod";

/**
 * `board.yaml` shape (spec 2.1). Human + agent owned: console drag and
 * `place_on_board`. Scans never read or overwrite this file.
 */

export const BOARD_KINDS = ["langgraph", "neo4j", "port", "text", "file", "link", "group"] as const;
export type BoardKind = (typeof BOARD_KINDS)[number];

export const boardSideSchema = z.enum(["top", "right", "bottom", "left"]);
const colorSchema = z.string().regex(/^(#[0-9a-fA-F]{6}|[1-6])$/);
const extrasSchema = z.record(z.string(), z.unknown());
export const boardItemSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(BOARD_KINDS),
  ref: z.string().min(1),
  title: z.string().min(1),
  x: z.number().int(),
  y: z.number().int(),
  width: z.number().int().min(1).max(100000).optional(),
  height: z.number().int().min(1).max(100000).optional(),
  text: z.string().max(1_000_000).optional(),
  color: colorSchema.optional(),
  subpath: z.string().startsWith("#").optional(),
  background: z.string().optional(),
  backgroundStyle: z.enum(["cover", "ratio", "repeat"]).optional(),
  /** Unknown JSON Canvas fields survive import/export without influencing execution. */
  canvasData: extrasSchema.optional(),
});
export type BoardItem = z.infer<typeof boardItemSchema>;

export const boardLinkSchema = z.object({
  from: z.string().min(1),
  to: z.string().min(1),
  id: z.string().min(1).optional(),
  label: z.string().max(10000).optional(),
  color: colorSchema.optional(),
  fromSide: boardSideSchema.optional(),
  toSide: boardSideSchema.optional(),
  fromEnd: z.enum(["none", "arrow"]).optional(),
  toEnd: z.enum(["none", "arrow"]).optional(),
  canvasData: extrasSchema.optional(),
});
export type BoardLink = z.infer<typeof boardLinkSchema>;

export const boardSchema = z.object({
  items: z.array(boardItemSchema).default([]),
  links: z.array(boardLinkSchema).default([]),
  viewport: z.object({ x: z.number().finite(), y: z.number().finite(), zoom: z.number().min(0.05).max(4) }).optional(),
  canvasData: extrasSchema.optional(),
});
export type Board = z.infer<typeof boardSchema>;
