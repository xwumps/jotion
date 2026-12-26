'use client';

import type {
  ContactBirthdayDto,
  ContactDto,
  ContactImportDto,
  CreateContactInput,
  ImportContactsInput,
  UpdateContactInput,
} from '@jotion/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiDelete, apiGet, apiPatch, apiPost, errorMessage } from '@/lib/api-client';
import { qk } from '@/lib/query-keys';

const listKey = (ws: string) => [...qk.contacts(ws), 'list'];
const birthdaysKey = (ws: string) => [...qk.contacts(ws), 'birthdays'];

export const useContacts = (ws: string, enabled = true) =>
  useQuery({
    enabled,
    queryKey: listKey(ws),
    queryFn: () => apiGet<ContactDto[]>(`/workspaces/${ws}/contacts`),
  });

/** Nur die Geburtstage, für Kalender, "Mein Tag" und die Zahl an der App */
export const useBirthdays = (ws: string) =>
  useQuery({
    queryKey: birthdaysKey(ws),
    queryFn: () => apiGet<ContactBirthdayDto[]>(`/workspaces/${ws}/contacts/birthdays`),
    staleTime: 60_000,
  });

export function useContactActions(ws: string) {
  const qc = useQueryClient();
  const key = listKey(ws);
  const patchList = (change: (list: ContactDto[]) => ContactDto[]) =>
    qc.setQueryData<ContactDto[]>(key, (list) => list && change(list));
  const refreshBirthdays = () => void qc.invalidateQueries({ queryKey: birthdaysKey(ws) });
  const onError = (e: unknown) => {
    toast.error(errorMessage(e));
    void qc.invalidateQueries({ queryKey: qk.contacts(ws) });
  };

  const create = useMutation({
    mutationFn: (input: CreateContactInput) =>
      apiPost<ContactDto>(`/workspaces/${ws}/contacts`, input),
    onSuccess: (c) => {
      patchList((list) => [...list, c]);
      refreshBirthdays();
    },
    onError,
  });
  const update = useMutation({
    mutationKey: [...qk.contacts(ws), 'update'],
    // Nacheinander, damit die letzte Änderung auch auf dem Server die letzte ist
    scope: { id: `contacts-${ws}` },
    mutationFn: ({ id, ...patch }: UpdateContactInput & { id: string }) =>
      apiPatch<ContactDto>(`/contacts/${id}`, patch),
    onMutate: ({ id, pageId: _, ...patch }) =>
      patchList((list) =>
        list.map((c) => (c.id === id ? ({ ...c, ...patch } as ContactDto) : c)),
      ),
    onSuccess: (c) => {
      // Wartet schon die nächste Änderung, würde diese Antwort sie kurz zurücknehmen
      if (qc.isMutating({ mutationKey: [...qk.contacts(ws), 'update'] }) <= 1)
        patchList((list) => list.map((x) => (x.id === c.id ? c : x)));
      refreshBirthdays();
    },
    onError,
  });
  const remove = useMutation({
    mutationFn: (id: string) => apiDelete(`/contacts/${id}`),
    onSuccess: (_, id) => {
      patchList((list) => list.filter((c) => c.id !== id));
      refreshBirthdays();
    },
    onError,
  });
  return { create, update, remove };
}
export type ContactActions = ReturnType<typeof useContactActions>;

export function useImportContacts(ws: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ImportContactsInput) =>
      apiPost<ContactImportDto>(`/workspaces/${ws}/contacts/import`, input),
    onSuccess: (_, input) =>
      input.dryRun ? undefined : qc.invalidateQueries({ queryKey: qk.contacts(ws) }),
    onError: (e) => toast.error(errorMessage(e)),
  });
}
