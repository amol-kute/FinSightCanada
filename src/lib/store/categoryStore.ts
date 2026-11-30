import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { Category, CategoryType } from "@/types";
import { DEFAULT_CATEGORIES } from "@/lib/categorization/categories";
import { createAppStateStorage, markAppStoreHydrated } from "./appStateStorage";
import {
  DEFAULT_SUBTYPES,
  DEFAULT_TRANSACTION_TYPES,
} from "@/lib/classification/defaults";
import {
  ClassificationListItem,
  ClassificationListName,
} from "@/lib/classification/types";

interface CategoryStore {
  categories: Category[];
  subtypes: ClassificationListItem[];
  types: ClassificationListItem[];
  addCategory: (category: Category) => void;
  updateCategory: (id: string, updates: Partial<Category>) => void;
  archiveCategory: (id: string, archived: boolean) => void;
  deleteCategory: (id: string) => void;
  addSubtype: (subtype: ClassificationListItem) => void;
  updateSubtype: (id: string, updates: Partial<ClassificationListItem>) => void;
  archiveSubtype: (id: string, archived: boolean) => void;
  deleteSubtype: (id: string) => void;
  updateType: (id: string, updates: Partial<ClassificationListItem>) => void;
  reorderItems: (list: ClassificationListName, ids: string[]) => void;
  getCategoryById: (id: string) => Category | undefined;
  initializeDefaultCategories: () => void;
  resetToDefaults: () => void;
}

const DEFAULT_STATE = {
  categories: DEFAULT_CATEGORIES,
  subtypes: DEFAULT_SUBTYPES,
  types: DEFAULT_TRANSACTION_TYPES,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function normalizeCategories(value: unknown): Category[] {
  if (!Array.isArray(value) || value.length === 0) {
    return DEFAULT_CATEGORIES;
  }

  const categories = value.flatMap((item, index) => {
    if (!isRecord(item) || typeof item.id !== "string" || typeof item.name !== "string") {
      return [];
    }

    const type = Object.values(CategoryType).find((candidate) => candidate === item.type);
    if (!type) {
      return [];
    }

    return [
      new Category(
        item.id,
        item.name,
        type,
        Array.isArray(item.keywords)
          ? item.keywords.filter((keyword): keyword is string => typeof keyword === "string")
          : [],
        typeof item.icon === "string" ? item.icon : undefined,
        typeof item.color === "string" ? item.color : "#6b7280",
        typeof item.order === "number" ? item.order : index,
        item.id === Category.DEFAULT_ID ? false : item.archived === true,
      ),
    ];
  });

  const fallback = DEFAULT_CATEGORIES.find((category) => category.id === Category.DEFAULT_ID)!;
  const fallbackIndex = categories.findIndex((category) => category.id === Category.DEFAULT_ID);
  if (fallbackIndex === -1) {
    categories.push(fallback);
  } else {
    categories[fallbackIndex] = new Category(
      fallback.id,
      fallback.name,
      fallback.type,
      fallback.keywords,
      fallback.icon,
      fallback.color,
      categories[fallbackIndex].order,
      false,
    );
  }

  return categories.sort((a, b) => a.order - b.order);
}

function normalizeList(
  value: unknown,
  defaults: ClassificationListItem[],
  protectedIds: string[] = [],
): ClassificationListItem[] {
  const rows = Array.isArray(value)
    ? value.flatMap((item, index) => {
        if (
          !isRecord(item) ||
          typeof item.id !== "string" ||
          typeof item.name !== "string"
        ) {
          return [];
        }

        return [{
          id: item.id,
          name: item.name,
          color: typeof item.color === "string" ? item.color : "#6b7280",
          order: typeof item.order === "number" ? item.order : index,
          archived: protectedIds.includes(item.id) ? false : item.archived === true,
        }];
      })
    : defaults;

  for (const protectedItem of defaults.filter((item) => protectedIds.includes(item.id))) {
    const index = rows.findIndex((item) => item.id === protectedItem.id);
    if (index === -1) {
      rows.push(protectedItem);
    }
  }

  return rows.sort((a, b) => a.order - b.order);
}

function normalizePersistedState(value: unknown): Pick<CategoryStore, "categories" | "subtypes" | "types"> {
  const state = isRecord(value) ? value : {};
  return {
    categories: normalizeCategories(state.categories),
    subtypes: normalizeList(state.subtypes, DEFAULT_SUBTYPES),
    types: normalizeList(state.types, DEFAULT_TRANSACTION_TYPES, ["credit", "debit"]),
  };
}

function replaceCategoryRegistry(categories: Category[]): void {
  Category.replaceAll(categories);
}

export const useCategoryStore = create<CategoryStore>()(
  persist(
    (set, get) => ({
      ...DEFAULT_STATE,

      addCategory: (category) =>
        set((state) => {
          if (state.categories.some((item) => item.id === category.id)) {
            return state;
          }
          const categories = [
            ...state.categories,
            new Category(
              category.id,
              category.name,
              category.type,
              category.keywords,
              category.icon,
              category.color,
              Math.max(-1, ...state.categories.map((item) => item.order)) + 1,
              false,
            ),
          ];
          replaceCategoryRegistry(categories);
          return { categories };
        }),

      updateCategory: (id, updates) =>
        set((state) => {
          const categories = state.categories.map((cat) => {
            if (cat.id !== id) return cat;
            return new Category(
              cat.id,
              cat.id === Category.DEFAULT_ID
                ? "Uncategorized"
                : updates.name ?? cat.name,
              updates.type ?? cat.type,
              updates.keywords ?? cat.keywords,
              updates.icon ?? cat.icon,
              updates.color ?? cat.color,
              updates.order ?? cat.order,
              cat.id === Category.DEFAULT_ID ? false : updates.archived ?? cat.archived,
            );
          });
          replaceCategoryRegistry(categories);
          return { categories };
        }),

      archiveCategory: (id, archived) =>
        set((state) => {
          if (id === Category.DEFAULT_ID) return state;
          const categories = state.categories.map((category) =>
            category.id === id ? new Category(
              category.id,
              category.name,
              category.type,
              category.keywords,
              category.icon,
              category.color,
              category.order,
              archived,
            ) : category
          );
          replaceCategoryRegistry(categories);
          return { categories };
        }),

      deleteCategory: (id) =>
        set((state) => {
          if (id === Category.DEFAULT_ID) return state;
          const categories = state.categories.filter((category) => category.id !== id);
          replaceCategoryRegistry(categories);
          return { categories };
        }),

      addSubtype: (subtype) =>
        set((state) => state.subtypes.some((item) => item.id === subtype.id)
          ? state
          : {
              subtypes: [
                ...state.subtypes,
                {
                  ...subtype,
                  order: Math.max(-1, ...state.subtypes.map((item) => item.order)) + 1,
                  archived: false,
                },
              ],
            }),

      updateSubtype: (id, updates) =>
        set((state) => ({
          subtypes: state.subtypes.map((item) =>
            item.id === id
              ? { ...item, ...updates, id: item.id, order: updates.order ?? item.order }
              : item
          ),
        })),

      archiveSubtype: (id, archived) =>
        set((state) => ({
          subtypes: state.subtypes.map((item) =>
            item.id === id ? { ...item, archived } : item
          ),
        })),

      deleteSubtype: (id) =>
        set((state) => ({
          subtypes: state.subtypes.filter((item) => item.id !== id),
        })),

      updateType: (id, updates) =>
        set((state) => ({
          types: state.types.map((item) =>
            item.id === id
              ? { ...item, name: updates.name ?? item.name, color: updates.color ?? item.color }
              : item
          ),
        })),

      reorderItems: (list, ids) =>
        set((state) => {
          const orderById = new Map(ids.map((id, order) => [id, order]));
          if (list === "categories") {
            const categories = state.categories.map((category) =>
              orderById.has(category.id)
                ? new Category(
                    category.id,
                    category.name,
                    category.type,
                    category.keywords,
                    category.icon,
                    category.color,
                    orderById.get(category.id)!,
                    category.archived,
                  )
                : category
            );
            replaceCategoryRegistry(categories);
            return { categories };
          }
          return {
            [list]: state[list].map((item) =>
              orderById.has(item.id)
                ? { ...item, order: orderById.get(item.id)! }
                : item
            ).sort((a, b) => a.order - b.order),
          };
        }),

      getCategoryById: (id) => {
        return get().categories.find((cat) => cat.id === id);
      },

      initializeDefaultCategories: () => {
        const state = get();
        const normalized = normalizePersistedState(state);
        replaceCategoryRegistry(normalized.categories);
        set(normalized);
      },

      resetToDefaults: () => {
        replaceCategoryRegistry(DEFAULT_CATEGORIES);
        set({
          categories: DEFAULT_CATEGORIES,
          subtypes: DEFAULT_SUBTYPES,
          types: DEFAULT_TRANSACTION_TYPES,
        });
      },
    }),
    {
      name: "category-storage",
      version: 3,
      storage: createJSONStorage(() => createAppStateStorage("category-storage")),
      skipHydration: true,
      onRehydrateStorage: () => (state, error) => {
        if (state) {
          replaceCategoryRegistry(state.categories);
        }
        markAppStoreHydrated("category-storage", error);
        if (!error) {
          import("./transactionStore")
            .then(({ useTransactionStore }) => useTransactionStore.persist.rehydrate())
            .catch((rehydrationError: unknown) =>
              markAppStoreHydrated("transaction-storage", rehydrationError)
            );
        }
      },
      merge: (persisted, current) => {
        const normalized = normalizePersistedState(persisted);
        replaceCategoryRegistry(normalized.categories);
        return { ...current, ...normalized };
      },
      migrate: (persisted, version) => {
        if (version < 2) {
          return DEFAULT_STATE as unknown as CategoryStore;
        }
        return normalizePersistedState(persisted) as CategoryStore;
      },
    },
  ),
);

export function getActiveCategories(): Category[] {
  return useCategoryStore.getState().categories
    .filter((category) => !category.archived)
    .sort((a, b) => a.order - b.order);
}

export function getActiveSubtypes(): ClassificationListItem[] {
  return useCategoryStore.getState().subtypes
    .filter((subtype) => !subtype.archived)
    .sort((a, b) => a.order - b.order);
}

export function getActiveTypes(): ClassificationListItem[] {
  return useCategoryStore.getState().types
    .filter((type) => !type.archived)
    .sort((a, b) => a.order - b.order);
}
