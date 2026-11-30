import { CategoryType } from "@/models/CategoryType";

export interface ClassificationListItem {
  id: string;
  name: string;
  color: string;
  order: number;
  archived: boolean;
}

export type ClassificationListName = "categories" | "subtypes" | "types";

export interface CategoryDefinition extends Omit<
  ClassificationListItem,
  "color" | "order" | "archived"
> {
  color?: string;
  order?: number;
  archived?: boolean;
  type: CategoryType;
  keywords: string[];
  icon?: string;
}
