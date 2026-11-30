"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { ArrowDown, ArrowUp, Archive, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Category } from "@/models/Category";
import { CategoryType } from "@/models/CategoryType";
import { DEFAULT_CATEGORIES } from "@/lib/categorization/categories";
import { DEFAULT_SUBTYPES } from "@/lib/classification/defaults";
import type { ClassificationListName } from "@/lib/classification/types";
import { useCategoryStore } from "@/lib/store/categoryStore";
import { useMerchantRuleStore, merchantRuleRepository } from "@/lib/store/merchantRuleStore";
import { useTransactionStore } from "@/lib/store/transactionStore";

interface EditableListItem {
  id: string;
  name: string;
  color?: string;
  order: number;
  archived: boolean;
}

type RemoveRequest = {
  list: ClassificationListName;
  item: EditableListItem;
  action: "archive" | "delete";
  targetId: string;
};

type ResetReference = {
  key: string;
  list: "categories" | "subtypes";
  item: EditableListItem;
  options: EditableListItem[];
};

function createId(name: string, existingIds: string[]): string {
  const base = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
    || "item";
  let id = base;
  let suffix = 2;
  while (existingIds.includes(id)) {
    id = `${base}-${suffix}`;
    suffix += 1;
  }
  return id;
}

export default function CategoriesRulesPage() {
  const categories = useCategoryStore((state) => state.categories);
  const subtypes = useCategoryStore((state) => state.subtypes);
  const types = useCategoryStore((state) => state.types);
  const addCategory = useCategoryStore((state) => state.addCategory);
  const updateCategory = useCategoryStore((state) => state.updateCategory);
  const archiveCategory = useCategoryStore((state) => state.archiveCategory);
  const deleteCategory = useCategoryStore((state) => state.deleteCategory);
  const addSubtype = useCategoryStore((state) => state.addSubtype);
  const updateSubtype = useCategoryStore((state) => state.updateSubtype);
  const archiveSubtype = useCategoryStore((state) => state.archiveSubtype);
  const deleteSubtype = useCategoryStore((state) => state.deleteSubtype);
  const updateType = useCategoryStore((state) => state.updateType);
  const reorderItems = useCategoryStore((state) => state.reorderItems);
  const resetToDefaults = useCategoryStore((state) => state.resetToDefaults);
  const transactions = useTransactionStore((state) => state.transactions);
  const reassignClassification = useTransactionStore((state) => state.reassignClassification);
  const rules = useMerchantRuleStore((state) => state.rules);

  const [newName, setNewName] = useState("");
  const [nameDrafts, setNameDrafts] = useState<Record<string, string>>({});
  const [newCategoryType, setNewCategoryType] = useState<CategoryType>(CategoryType.Expense);
  const [removeRequest, setRemoveRequest] = useState<RemoveRequest | null>(null);
  const [resetReferences, setResetReferences] = useState<ResetReference[]>([]);
  const [resetTargets, setResetTargets] = useState<Record<string, string>>({});
  const [showResetDialog, setShowResetDialog] = useState(false);

  const lists = useMemo(() => ({
    categories: [...categories].sort((a, b) => a.order - b.order),
    subtypes: [...subtypes].sort((a, b) => a.order - b.order),
    types: [...types].sort((a, b) => a.order - b.order),
  }), [categories, subtypes, types]);

  const getUsageCount = (list: ClassificationListName, id: string) => {
    const transactionCount = transactions.filter((transaction) =>
      list === "categories"
        ? transaction.category.id === id
        : list === "subtypes"
          ? transaction.transactionSubType === id
          : transaction.type === id
    ).length;
    const ruleCount = list === "categories"
      ? rules.filter((rule) => rule.categoryId === id).length
      : 0;
    return transactionCount + ruleCount;
  };

  const getRemovalTargetOptions = (list: ClassificationListName, id: string) =>
    lists[list].filter((item) => item.id !== id && !item.archived);

  const removeItem = (
    list: ClassificationListName,
    item: EditableListItem,
    action: "archive" | "delete",
  ) => {
    if (list === "categories" && item.id === Category.DEFAULT_ID) return;
    if (list === "types") return;
    if (action === "archive" && item.archived) {
      if (list === "categories") archiveCategory(item.id, false);
      else archiveSubtype(item.id, false);
      return;
    }

    const usage = getUsageCount(list, item.id);
    if (usage > 0) {
      const targets = getRemovalTargetOptions(list, item.id);
      if (targets.length === 0) {
        toast.error("Add another active list item before removing this one.");
        return;
      }
      setRemoveRequest({ list, item, action, targetId: targets[0].id });
      return;
    }

    if (list === "categories") {
      merchantRuleRepository.reassignCategory(item.id, Category.DEFAULT_ID);
      if (action === "delete") deleteCategory(item.id);
      else archiveCategory(item.id, true);
    } else {
      if (action === "delete") deleteSubtype(item.id);
      else archiveSubtype(item.id, true);
    }
  };

  const confirmRemoval = () => {
    if (!removeRequest) return;
    const { list, item, action, targetId } = removeRequest;
    reassignClassification(list, item.id, targetId);
    if (list === "categories") {
      merchantRuleRepository.reassignCategory(item.id, targetId);
      if (action === "delete") deleteCategory(item.id);
      else archiveCategory(item.id, true);
    } else if (list === "subtypes") {
      if (action === "delete") deleteSubtype(item.id);
      else archiveSubtype(item.id, true);
    }
    setRemoveRequest(null);
  };

  const openResetDialog = () => {
    const defaultCategoryIds = new Set(DEFAULT_CATEGORIES.map((item) => item.id));
    const defaultSubtypeIds = new Set(DEFAULT_SUBTYPES.map((item) => item.id));
    const references: ResetReference[] = [
      ...categories
        .filter((item) => !defaultCategoryIds.has(item.id) && getUsageCount("categories", item.id) > 0)
        .map((item) => ({
          key: `categories:${item.id}`,
          list: "categories" as const,
          item,
          options: DEFAULT_CATEGORIES,
        })),
      ...subtypes
        .filter((item) => !defaultSubtypeIds.has(item.id) && getUsageCount("subtypes", item.id) > 0)
        .map((item) => ({
          key: `subtypes:${item.id}`,
          list: "subtypes" as const,
          item,
          options: DEFAULT_SUBTYPES,
        })),
    ];
    setResetReferences(references);
    setResetTargets(Object.fromEntries(references.map((reference) => [
      reference.key,
      reference.options.find((option) =>
        reference.list === "categories"
          ? option.id === Category.DEFAULT_ID
          : option.id === "adjustment"
      )?.id ?? reference.options[0]?.id ?? "",
    ])));
    setShowResetDialog(true);
  };

  const confirmReset = () => {
    for (const reference of resetReferences) {
      const targetId = resetTargets[reference.key];
      if (!targetId) {
        toast.error("Choose a destination for every in-use item.");
        return;
      }
      reassignClassification(reference.list, reference.item.id, targetId);
      if (reference.list === "categories") {
        merchantRuleRepository.reassignCategory(reference.item.id, targetId);
      }
    }
    resetToDefaults();
    setShowResetDialog(false);
    toast.success("Classification lists reset to defaults.");
  };

  const addItem = (list: "categories" | "subtypes") => {
    const name = newName.trim();
    if (!name) return;
    if (list === "categories") {
      const id = createId(name, categories.map((item) => item.id));
      addCategory(new Category(
        id,
        name,
        newCategoryType,
        [],
        undefined,
        "#6b7280",
      ));
    } else {
      const id = createId(name, subtypes.map((item) => item.id));
      addSubtype({
        id,
        name,
        color: "#6b7280",
        order: subtypes.length,
        archived: false,
      });
    }
    setNewName("");
  };

  const moveItem = (list: ClassificationListName, itemId: string, offset: number) => {
    const rows = lists[list];
    const index = rows.findIndex((item) => item.id === itemId);
    const nextIndex = index + offset;
    if (index < 0 || nextIndex < 0 || nextIndex >= rows.length) return;
    const ids = rows.map((item) => item.id);
    [ids[index], ids[nextIndex]] = [ids[nextIndex], ids[index]];
    reorderItems(list, ids);
  };

  const renderList = (list: ClassificationListName) => {
    const rows = lists[list];
    return (
      <div className="space-y-3">
        {list !== "types" && (
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-52 flex-1 space-y-2">
              <Label htmlFor={`new-${list}`}>Add {list === "categories" ? "category" : "subtype"}</Label>
              <Input
                id={`new-${list}`}
                value={newName}
                onChange={(event) => setNewName(event.target.value)}
                placeholder={`Name`}
                onKeyDown={(event) => {
                  if (event.key === "Enter") addItem(list);
                }}
              />
            </div>
            {list === "categories" && (
              <Select
                value={newCategoryType}
                onValueChange={(value) => {
                  const categoryType = Object.values(CategoryType).find((type) => type === value);
                  if (categoryType) setNewCategoryType(categoryType);
                }}
              >
                <SelectTrigger className="w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={CategoryType.Expense}>Expense</SelectItem>
                  <SelectItem value={CategoryType.Income}>Income</SelectItem>
                  <SelectItem value={CategoryType.Excluded}>Excluded</SelectItem>
                </SelectContent>
              </Select>
            )}
            <Button onClick={() => addItem(list)} disabled={!newName.trim()}>Add</Button>
          </div>
        )}

        <div className="space-y-2">
          {rows.map((item, index) => {
            const isFallback = list === "categories" && item.id === Category.DEFAULT_ID;
            const isProtectedType = list === "types";
            return (
              <div key={item.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3">
                <div className="flex flex-col">
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Move ${item.name} up`}
                    disabled={index === 0}
                    onClick={() => moveItem(list, item.id, -1)}
                  ><ArrowUp className="h-4 w-4" /></Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Move ${item.name} down`}
                    disabled={index === rows.length - 1}
                    onClick={() => moveItem(list, item.id, 1)}
                  ><ArrowDown className="h-4 w-4" /></Button>
                </div>
                <Input
                  aria-label={`${item.name} label`}
                  value={nameDrafts[`${list}:${item.id}`] ?? item.name}
                  className="min-w-40 flex-1"
                  disabled={isFallback}
                  onChange={(event) => setNameDrafts((current) => ({
                    ...current,
                    [`${list}:${item.id}`]: event.target.value,
                  }))}
                  onBlur={() => {
                    const key = `${list}:${item.id}`;
                    const name = (nameDrafts[key] ?? item.name).trim();
                    if (name) {
                      if (list === "categories") updateCategory(item.id, { name });
                      else if (list === "subtypes") updateSubtype(item.id, { name });
                      else updateType(item.id, { name });
                    }
                    setNameDrafts((current) => {
                      const next = { ...current };
                      delete next[key];
                      return next;
                    });
                  }}
                />
                <Input
                  aria-label={`${item.name} color`}
                  type="color"
                  value={item.color}
                  className="h-10 w-14 p-1"
                  onChange={(event) => {
                    if (list === "categories") updateCategory(item.id, { color: event.target.value });
                    else if (list === "subtypes") updateSubtype(item.id, { color: event.target.value });
                    else updateType(item.id, { color: event.target.value });
                  }}
                />
                {item.archived && <Badge variant="outline">Archived</Badge>}
                {isFallback && <Badge variant="secondary">Fallback</Badge>}
                {isProtectedType && <Badge variant="secondary">Protected</Badge>}
                {!isProtectedType && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={isFallback}
                    onClick={() => removeItem(list, item, "archive")}
                    title={isFallback ? "Uncategorized cannot be archived" : undefined}
                  >
                    {item.archived ? <RotateCcw className="mr-1 h-4 w-4" /> : <Archive className="mr-1 h-4 w-4" />}
                    {item.archived ? "Restore" : "Archive"}
                  </Button>
                )}
                {!isProtectedType && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Delete ${item.name}`}
                    disabled={isFallback}
                    onClick={() => removeItem(list, item, "delete")}
                  ><Trash2 className="h-4 w-4 text-destructive" /></Button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const removalTargets = removeRequest
    ? getRemovalTargetOptions(removeRequest.list, removeRequest.item.id)
    : [];

  return (
    <div className="flex-1 overflow-y-auto p-6">
      <div className="mx-auto max-w-4xl space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold">Categories &amp; Rules</h1>
            <p className="text-sm text-muted-foreground">
              Manage the category, subtype, and transaction type lists used across FinSight.
            </p>
          </div>
          <Button variant="outline" onClick={openResetDialog}>Reset to defaults</Button>
        </div>

        <Card>
          <CardHeader><CardTitle>Classification lists</CardTitle></CardHeader>
          <CardContent>
            <Tabs defaultValue="categories">
              <TabsList className="grid w-full grid-cols-3">
                <TabsTrigger value="categories">Categories</TabsTrigger>
                <TabsTrigger value="subtypes">Subtypes</TabsTrigger>
                <TabsTrigger value="types">Types</TabsTrigger>
              </TabsList>
              <TabsContent value="categories" className="pt-4">{renderList("categories")}</TabsContent>
              <TabsContent value="subtypes" className="pt-4">{renderList("subtypes")}</TabsContent>
              <TabsContent value="types" className="pt-4">{renderList("types")}</TabsContent>
            </Tabs>
            <p className="mt-4 text-xs text-muted-foreground">
              Debit and Credit remain protected because transaction direction drives signed amounts and cash-flow calculations.
            </p>
          </CardContent>
        </Card>
      </div>

      <Dialog open={Boolean(removeRequest)} onOpenChange={(open) => !open && setRemoveRequest(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Move transactions before {removeRequest?.action === "delete" ? "deleting" : "archiving"}?</DialogTitle>
            <DialogDescription>
              {removeRequest && getUsageCount(removeRequest.list, removeRequest.item.id)} transaction or learned-rule reference(s) use
              {" "}{removeRequest?.item.name}. Choose an active destination.
            </DialogDescription>
          </DialogHeader>
          <Select
            value={removeRequest?.targetId}
            onValueChange={(targetId) => setRemoveRequest((current) => current ? { ...current, targetId } : null)}
          >
            <SelectTrigger><SelectValue placeholder="Choose destination" /></SelectTrigger>
            <SelectContent>
              {removalTargets.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRemoveRequest(null)}>Cancel</Button>
            <Button onClick={confirmRemoval} disabled={!removeRequest?.targetId}>Move &amp; continue</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showResetDialog} onOpenChange={setShowResetDialog}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Reset lists to defaults?</DialogTitle>
            <DialogDescription>
              Custom list entries will be removed. Choose a default destination for each in-use custom value.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {resetReferences.length === 0 ? (
              <p className="text-sm text-muted-foreground">No in-use custom values need reassignment.</p>
            ) : resetReferences.map((reference) => (
              <div key={reference.key} className="space-y-2">
                <Label>{reference.list === "categories" ? "Category" : "Subtype"}: {reference.item.name}</Label>
                <Select
                  value={resetTargets[reference.key]}
                  onValueChange={(value) => setResetTargets((current) => ({ ...current, [reference.key]: value }))}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {reference.options.map((option) => (
                      <SelectItem key={option.id} value={option.id}>{option.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowResetDialog(false)}>Cancel</Button>
            <Button variant="destructive" onClick={confirmReset}>Reset to defaults</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
