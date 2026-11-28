import type { Mode } from "./model";
export interface WishReuseOptions {
  sourceListId: string;
  sourceRevision: number;
  items: Array<{
    id: string;
    revision: number;
    title: string;
    archived: boolean;
    canMove: boolean;
  }>;
  destinations: Array<{
    id: string;
    revision: number;
    name: string;
    mode: Mode;
    revealAfter?: string | null;
    timeZone?: string;
    audience: string[];
  }>;
  canCreate: boolean;
  groups: Array<{ id: string; name: string }>;
}
