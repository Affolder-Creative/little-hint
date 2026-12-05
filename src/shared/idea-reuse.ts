export type IdeaReuseOperation = "copy" | "assign";

export interface IdeaReuseRecipient {
  id: string;
  name: string;
  share: number;
  listId: string | null;
  listName?: string;
}

export interface IdeaReuseOptions {
  id: string;
  revision: number;
  title: string;
  archived: boolean;
  recipients: IdeaReuseRecipient[];
  products: Array<{ id: string; title: string }>;
  destinations: Array<{
    id: string;
    name: string;
    recipientIds: string[];
    archived: boolean;
  }>;
}

export interface IdeaReuseInput {
  id: string;
  sourceRevision: number;
  operation: IdeaReuseOperation;
  allocations: Array<{ recipientId: string; listId: string | null }>;
}

export interface IdeaReuseReview {
  token: string;
  operation: IdeaReuseOperation;
  title: string;
  recipients: IdeaReuseRecipient[];
  products: Array<{ id: string; title: string }>;
  duplicates: Array<{ id: string; title: string }>;
  records: Array<{ id: string; title: string; kind: "plan" | "purchase" }>;
}

export interface IdeaReuseSaveInput extends IdeaReuseInput {
  reviewToken: string;
  allowDuplicates?: boolean;
}
