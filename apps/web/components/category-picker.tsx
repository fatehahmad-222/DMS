"use client";

import { useState } from 'react';
import { Button, Input, Label, Select } from '@dms/ui';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';

export interface CategoryOption {
  id: string;
  code: string;
  name: string;
}

interface CategoryPickerProps {
  categories: CategoryOption[];
  value: string;
  onChange: (id: string) => void;
  id?: string;
}

export function CategoryPicker({
  categories,
  value,
  onChange,
  id = 'categoryId',
}: CategoryPickerProps) {
  const [creating, setCreating] = useState(false);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [createdCategories, setCreatedCategories] = useState<CategoryOption[]>([]);

  const options = [
    ...categories,
    ...createdCategories.filter((item) => !categories.some((existing) => existing.id === item.id)),
  ];

  const handleCreate = async () => {
    if (!code.trim() || !name.trim()) {
      toast.error('Category code and name are required');
      return;
    }
    setSaving(true);
    try {
      const created = await apiFetch<CategoryOption>('/api/masters/categories', {
        method: 'POST',
        body: JSON.stringify({ code: code.trim(), name: name.trim() }),
      });
      setCreatedCategories((previous) => [...previous, created]);
      onChange(created.id);
      setCode('');
      setName('');
      setCreating(false);
      toast.success('Category added');
    } catch (error: any) {
      toast.error(error?.message ?? 'Failed to add category');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>Category</Label>
      <Select id={id} value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">Select category</option>
        {options.map((category) => (
          <option key={category.id} value={category.id}>
            {category.code} — {category.name}
          </option>
        ))}
      </Select>
      {!creating ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs"
          onClick={() => setCreating(true)}
        >
          <Plus className="h-3 w-3" /> New category
        </Button>
      ) : (
        <div className="space-y-2 rounded-md border border-border bg-muted/40 p-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <Input
              aria-label="Category code"
              placeholder="Category code"
              value={code}
              onChange={(event) => setCode(event.target.value)}
            />
            <Input
              aria-label="Category name"
              placeholder="Category name"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <div className="flex gap-2">
            <Button type="button" size="sm" disabled={saving} onClick={handleCreate}>
              {saving ? 'Saving…' : 'Save category'}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setCreating(false)}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
