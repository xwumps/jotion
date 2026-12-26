'use client';

import type {
  AddShoppingInput,
  CreateMealInput,
  CreateRecipeInput,
  MarkRecipeInput,
  MealDto,
  RecipeDetailDto,
  RecipeDto,
  RecipeSavedDto,
  ShoppingItemDto,
  UpdateMealInput,
  UpdateRecipeInput,
  UpdateShoppingInput,
} from '@jotion/shared';
import {
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useMemo } from 'react';
import { toast } from 'sonner';
import {
  ApiClientError,
  apiDelete,
  apiGet,
  apiPatch,
  apiPost,
  apiPut,
  errorMessage,
} from '@/lib/api-client';
import { qk } from '@/lib/query-keys';
import { recipesHref } from '@/lib/recipes';

const listKey = (ws: string) => [...qk.recipes(ws), 'recipes', 'list'];
const itemKey = (ws: string, id: string) => [...qk.recipes(ws), 'recipes', 'item', id];
const mealsKey = (ws: string) => [...qk.recipes(ws), 'meals'];
const shoppingKey = (ws: string) => [...qk.recipes(ws), 'shopping'];

export const useRecipes = (ws: string) =>
  useQuery({
    queryKey: listKey(ws),
    queryFn: () => apiGet<RecipeDto[]>(`/workspaces/${ws}/recipes`),
  });

export const useRecipe = (ws: string, id: string) =>
  useQuery({
    queryKey: itemKey(ws, id),
    queryFn: () => apiGet<RecipeDetailDto>(`/recipes/${id}`),
    retry: false,
  });

export const useMeals = (ws: string, from: string, to: string) =>
  useQuery({
    queryKey: [...mealsKey(ws), from, to],
    queryFn: () => apiGet<MealDto[]>(`/workspaces/${ws}/meals?from=${from}&to=${to}`),
    placeholderData: (old) => old,
  });

function patchRecipe(qc: QueryClient, ws: string, id: string, patch: Partial<RecipeDetailDto>) {
  qc.setQueryData<RecipeDto[]>(listKey(ws), (list) =>
    list?.map((r) => (r.id === id ? { ...r, ...patch } : r)),
  );
  qc.setQueryData<RecipeDetailDto>(itemKey(ws, id), (r) => r && { ...r, ...patch });
}

export function useRecipeActions(ws: string) {
  const t = useTranslations('recipes');
  const qc = useQueryClient();
  const router = useRouter();
  const refresh = () => qc.invalidateQueries({ queryKey: qk.recipes(ws) });
  const onError = (e: unknown) => {
    toast.error(errorMessage(e));
    void refresh();
  };
  const create = useMutation({
    mutationFn: (input: CreateRecipeInput) =>
      apiPost<RecipeDetailDto>(`/workspaces/${ws}/recipes`, input),
    onSuccess: refresh,
    onError,
  });
  const load = useMutation({
    mutationFn: (input: { url: string }) =>
      apiPost<RecipeSavedDto>(`/workspaces/${ws}/recipes/import`, input),
    onSuccess: (r) => {
      toast.success(t(r.existing ? 'existing' : 'imported', { title: r.title }), {
        action: { label: t('open'), onClick: () => router.push(recipesHref(ws, r.id)) },
      });
      return refresh();
    },
    onError,
  });
  const update = useMutation({
    mutationFn: ({ id, ...patch }: UpdateRecipeInput & { id: string }) =>
      apiPatch<RecipeDetailDto>(`/recipes/${id}`, patch),
    onSuccess: (r) => patchRecipe(qc, ws, r.id, r),
    onError,
  });
  const mark = useMutation({
    mutationFn: ({ id, ...patch }: MarkRecipeInput & { id: string }) =>
      apiPut(`/recipes/${id}/mark`, patch),
    onMutate: ({ id, ...patch }) => patchRecipe(qc, ws, id, patch),
    onSuccess: () => qc.invalidateQueries({ queryKey: [...qk.recipes(ws), 'recipes'] }),
    onError,
  });
  const cooked = useMutation({
    mutationFn: (v: { id: string; day: string }) =>
      apiPost<RecipeDetailDto>(`/recipes/${v.id}/cooked`, { day: v.day }),
    onSuccess: (r) => patchRecipe(qc, ws, r.id, r),
    onError,
  });
  const remove = useMutation({
    mutationFn: (id: string) => apiDelete(`/recipes/${id}`),
    onSuccess: (_, id) => {
      qc.setQueryData<RecipeDto[]>(listKey(ws), (l) => l?.filter((r) => r.id !== id));
      void refresh();
    },
    onError,
  });
  return { create, load, update, mark, cooked, remove };
}

export function useMealActions(ws: string) {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: qk.recipes(ws) });
  const onError = (e: unknown) => {
    toast.error(errorMessage(e));
    void refresh();
  };
  const each = (fn: (list: MealDto[]) => MealDto[]) =>
    qc.setQueriesData<MealDto[]>({ queryKey: mealsKey(ws) }, (l) => l && fn(l));
  const add = useMutation({
    mutationFn: (input: CreateMealInput) => apiPost<MealDto>(`/workspaces/${ws}/meals`, input),
    onSuccess: refresh,
    onError,
  });
  const update = useMutation({
    mutationFn: ({ id, ...patch }: UpdateMealInput & { id: string }) =>
      apiPatch<MealDto>(`/meals/${id}`, patch),
    onMutate: ({ id, ...patch }) =>
      each((l) => l.map((m) => (m.id === id ? { ...m, ...patch } : m))),
    onSuccess: refresh,
    onError,
  });
  const remove = useMutation({
    mutationFn: (id: string) => apiDelete(`/meals/${id}`),
    onMutate: (id) => each((l) => l.filter((m) => m.id !== id)),
    onSuccess: refresh,
    onError,
  });
  return { add, update, remove };
}

type Patch = UpdateShoppingInput & { id: string };

/**
 * Einkaufsliste. Laufende Änderungen liegen über dem Stand vom Server, bis sie bestätigt sind:
 * So springt nichts zurück, wenn dazwischen etwas von anderen ankommt, und ohne Netz im Laden
 * gelten die Häkchen weiter und werden nachgereicht.
 */
export function useShopping(ws: string) {
  const query = useQuery({
    queryKey: shoppingKey(ws),
    queryFn: () => apiGet<ShoppingItemDto[]>(`/workspaces/${ws}/shopping`),
  });
  const pending = useMutationState({
    filters: { mutationKey: ['shopping', ws], status: 'pending' },
    select: (m) => m.state.variables as Patch,
  });
  const items = useMemo(
    () =>
      query.data?.map((i) =>
        pending.reduce<ShoppingItemDto>(
          (x, { id, ...patch }) => (x.id === id ? { ...x, ...patch } : x),
          i,
        ),
      ),
    [query.data, pending],
  );
  return { query, items };
}

export function useShoppingActions(ws: string) {
  const qc = useQueryClient();
  const key = shoppingKey(ws);
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: [...qk.recipes(ws), 'summary'] });
    return qc.invalidateQueries({ queryKey: key });
  };
  const onError = (e: unknown) => {
    toast.error(errorMessage(e));
    void refresh();
  };
  const add = useMutation({
    mutationFn: (input: AddShoppingInput) =>
      apiPost<ShoppingItemDto[]>(`/workspaces/${ws}/shopping`, input),
    onSuccess: (list) => {
      qc.setQueryData(key, list);
      void qc.invalidateQueries({ queryKey: [...qk.recipes(ws), 'summary'] });
    },
    onError,
  });
  const update = useMutation({
    mutationKey: ['shopping', ws],
    mutationFn: ({ id, ...patch }: Patch) => apiPatch<ShoppingItemDto>(`/shopping/${id}`, patch),
    // Wackliger Empfang im Laden: noch einmal versuchen, eine Absage des Servers gilt
    retry: (tries, e) => tries < 4 && !(e instanceof ApiClientError),
    onSuccess: async (item, { id }) => {
      await qc.cancelQueries({ queryKey: key });
      qc.setQueryData<ShoppingItemDto[]>(key, (l) => l?.map((i) => (i.id === id ? item : i)));
      void refresh();
    },
    onError,
  });
  const remove = useMutation({
    mutationFn: (id: string) => apiDelete(`/shopping/${id}`),
    onMutate: (id) => qc.setQueryData<ShoppingItemDto[]>(key, (l) => l?.filter((i) => i.id !== id)),
    onSettled: refresh,
    onError,
  });
  const clearDone = useMutation({
    mutationFn: () => apiDelete(`/workspaces/${ws}/shopping/done`),
    onMutate: () => qc.setQueryData<ShoppingItemDto[]>(key, (l) => l?.filter((i) => !i.done)),
    onSettled: refresh,
    onError,
  });
  return { add, update, remove, clearDone };
}
