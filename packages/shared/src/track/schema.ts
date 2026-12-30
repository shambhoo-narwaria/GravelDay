import { z } from "zod";
const num = z.number().finite();
export const trackSchema = z.object({
  date: z.string(),
  name: z.string(),
  tagline: z.string().optional(),
  seed: num,
  biome: num.int().min(0).max(5),
  length: num.positive(),
  points: z
    .array(
      z.object({
        x: num,
        y: num,
        z: num,
        h: num,
        curve: num,
        bank: num,
        width: num.min(5.5).max(7),
      }),
    )
    .min(400)
    .max(600),
});
export type TrackData = z.infer<typeof trackSchema>;
export type Point = TrackData["points"][number];
export type Position = { x: number; y: number; z: number };
