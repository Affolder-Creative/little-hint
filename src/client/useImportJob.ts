import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ImportJob } from "../shared/model";
import { useAccountWork } from "./useAccountWork";

export function useImportJob(accountId: string, initial?: ImportJob) {
  const { api } = useAccountWork(accountId);
  const client = useQueryClient();
  const [id, setId] = useState(initial?.id ?? "");
  const [creating, setCreating] = useState(false);
  const generation = useRef(0);
  const starting = useRef(false);
  useEffect(
    () => () => {
      generation.current++;
    },
    [accountId],
  );
  const query = useQuery({
    queryKey: ["import", accountId, id],
    queryFn: ({ signal }) =>
      api<ImportJob>(`imports/${id}`, undefined, { signal }),
    enabled: (q) =>
      !!id &&
      (!q.state.data || ["pending", "running"].includes(q.state.data.status)),
    initialData: initial,
    staleTime: 0,
    retry: false,
    refetchIntervalInBackground: false,
    refetchInterval: (q) =>
      !q.state.error &&
      ["pending", "running"].includes(q.state.data?.status ?? "")
        ? 2000
        : false,
  });
  function reset() {
    generation.current++;
    void client.cancelQueries({ queryKey: ["import", accountId, id] });
    setId("");
    setCreating(false);
  }
  async function start(
    url: string,
    forceRefresh = false,
    draft?: Pick<
      NonNullable<ImportJob["draft"]>,
      | "archived"
      | "spendingListId"
      | "spendingAllocations"
      | "listId"
      | "kind"
      | "recipientId"
      | "recipientIds"
      | "excludedUserIds"
      | "friendEntryId"
      | "visibility"
      | "groupIds"
      | "descriptionRich"
      | "fields"
      | "touched"
    >,
  ) {
    if (starting.current) return;
    starting.current = true;
    reset();
    const current = generation.current;
    setCreating(true);
    try {
      const job = await api<ImportJob>("imports", { url, forceRefresh, draft });
      if (current !== generation.current) return;
      client.setQueryData(["import", accountId, job.id], job);
      if (job.draft) void client.invalidateQueries({ queryKey: ["world"] });
      setId(job.id);
      return job;
    } catch (error) {
      if (current === generation.current) throw error;
    } finally {
      starting.current = false;
      if (current === generation.current) setCreating(false);
    }
  }
  return {
    creating,
    job: id ? query.data : undefined,
    error: id ? query.error : null,
    busy:
      creating ||
      (!!id &&
        !query.isError &&
        ["pending", "running"].includes(query.data?.status ?? "")),
    start,
    reset,
    retry: () => query.refetch(),
  };
}
