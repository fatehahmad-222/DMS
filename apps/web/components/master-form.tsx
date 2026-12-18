"use client";

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Select,
} from '@dms/ui';
import { ArrowLeft, Save } from 'lucide-react';
import { apiFetch } from '@/lib/api';

export interface MasterOption {
  value: string;
  label: string;
}

export interface MasterField {
  name: string;
  label: string;
  type: 'text' | 'email' | 'number' | 'date' | 'select' | 'checkbox' | 'password';
  options?: MasterOption[];
  optionsKey?: 'branches' | 'companies' | 'staff';
  clearable?: boolean;
  required?: boolean;
  step?: string;
  span?: 1 | 2 | 3;
  help?: string;
  placeholder?: string;
}

interface LookupItem {
  id: string;
  code: string;
  name: string;
}

interface Lookups {
  branches: LookupItem[];
  companies: LookupItem[];
  staff: LookupItem[];
}

type FormValues = Record<string, string | boolean>;

export interface MasterFormProps {
  title: string;
  description?: string;
  endpoint: string;
  backHref: string;
  fields: MasterField[];
  defaults?: Record<string, string | number | boolean | null | undefined>;
  submitLabel?: string;
  id?: string;
}

function buildInitialValues(fields: MasterField[], defaults: MasterFormProps['defaults']): FormValues {
  const values: FormValues = {};
  for (const field of fields) {
    const preset = defaults?.[field.name];
    if (field.type === 'checkbox') {
      values[field.name] = Boolean(preset);
    } else if (preset === null || preset === undefined) {
      values[field.name] = '';
    } else {
      values[field.name] = String(preset);
    }
  }
  return values;
}

export function MasterForm({
  title,
  description,
  endpoint,
  backHref,
  fields,
  defaults,
  submitLabel,
  id,
}: MasterFormProps) {
  const router = useRouter();
  const [values, setValues] = useState<FormValues>(() => buildInitialValues(fields, defaults));
  const [lookups, setLookups] = useState<Lookups>({ branches: [], companies: [], staff: [] });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const needsLookups = fields.some((field) => field.optionsKey);
        if (needsLookups) {
          const res = await fetch('/api/masters/lookups', {
            credentials: 'same-origin',
            cache: 'no-store',
          });
          if (res.ok) {
            const body = (await res.json()) as { data?: Lookups };
            if (active && body.data) setLookups(body.data);
          }
        }
        if (id) {
          const res = await fetch(`${endpoint}/${id}`, {
            credentials: 'same-origin',
            cache: 'no-store',
          });
          const body = await res.json().catch(() => null);
          if (!res.ok) throw new Error(body?.error?.message ?? `HTTP ${res.status}`);
          const data = (body as { data?: Record<string, unknown> }).data ?? {};
          if (!active) return;
          setValues((current) => {
            const next = { ...current };
            for (const field of fields) {
              const raw = data[field.name];
              if (field.type === 'checkbox') {
                next[field.name] = Boolean(raw);
              } else if (raw === null || raw === undefined) {
                next[field.name] = '';
              } else if (field.type === 'date') {
                next[field.name] = String(raw).slice(0, 10);
              } else {
                next[field.name] = String(raw);
              }
            }
            return next;
          });
        }
      } catch (e: any) {
        if (active) setLoadError(e?.message ?? 'Could not load this record.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [endpoint, fields, id]);

  const optionsFor = (field: MasterField): MasterOption[] => {
    if (field.options) return field.options;
    if (!field.optionsKey) return [];
    return lookups[field.optionsKey].map((item) => ({
      value: item.id,
      label: `${item.code} — ${item.name}`,
    }));
  };

  const setField = (name: string, value: string | boolean) => {
    setValues((current) => ({ ...current, [name]: value }));
    setErrors((current) => {
      if (!current[name]) return current;
      const next = { ...current };
      delete next[name];
      return next;
    });
  };

  const validate = (): boolean => {
    const next: Record<string, string> = {};
    for (const field of fields) {
      const value = values[field.name];
      const text = typeof value === 'string' ? value.trim() : value;
      if (field.required && (text === '' || text === null || text === undefined)) {
        next[field.name] = `${field.label} is required`;
        continue;
      }
      if (field.type === 'email' && typeof text === 'string' && text) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) {
          next[field.name] = 'Enter a valid email';
        }
      }
      if (field.type === 'number' && typeof text === 'string' && text !== '') {
        if (Number.isNaN(Number(text))) next[field.name] = 'Enter a valid number';
      }
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!validate()) return;
    const payload: Record<string, unknown> = {};
    for (const field of fields) {
      const value = values[field.name];
      if (field.type === 'checkbox') {
        payload[field.name] = Boolean(value);
      } else if (field.type === 'number') {
        const text = typeof value === 'string' ? value.trim() : '';
        payload[field.name] = text === '' ? null : Number(text);
      } else {
        const text = typeof value === 'string' ? value.trim() : '';
        payload[field.name] = text === '' ? null : text;
      }
    }
    setSubmitting(true);
    try {
      await apiFetch(id ? `${endpoint}/${id}` : endpoint, {
        method: id ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      });
      toast.success(id ? 'Changes saved' : 'Record created');
      router.push(backHref);
      router.refresh();
    } catch (e: any) {
      toast.error(e?.message ?? 'Could not save. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <p className="py-20 text-center text-sm text-muted-foreground">Loading…</p>;
  if (loadError) {
    return (
      <div className="space-y-4 py-20 text-center">
        <p className="text-sm text-destructive">{loadError}</p>
        <Button asChild variant="outline">
          <Link href={backHref}>Go back</Link>
        </Button>
      </div>
    );
  }

  const spanClass = (span?: 1 | 2 | 3) =>
    span === 3 ? 'sm:col-span-2 lg:col-span-3' : span === 2 ? 'sm:col-span-2' : '';

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <Button asChild variant="ghost" size="sm" className="mb-2 -ml-2">
            <Link href={backHref}>
              <ArrowLeft className="h-4 w-4" />
              Back
            </Link>
          </Button>
          <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
          {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Details</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {fields.map((field) => {
            const value = values[field.name];
            const error = errors[field.name];
            if (field.type === 'checkbox') {
              return (
                <div key={field.name} className={`flex items-center gap-2 pt-6 ${spanClass(field.span)}`}>
                  <input
                    id={field.name}
                    type="checkbox"
                    className="h-4 w-4"
                    checked={Boolean(value)}
                    onChange={(event) => setField(field.name, event.target.checked)}
                  />
                  <Label htmlFor={field.name}>{field.label}</Label>
                </div>
              );
            }
            return (
              <div key={field.name} className={spanClass(field.span)}>
                <Label htmlFor={field.name}>{field.label}</Label>
                {field.type === 'select' ? (
                  <Select
                    id={field.name}
                    value={String(value ?? '')}
                    onChange={(event) => setField(field.name, event.target.value)}
                  >
                    {(field.clearable || value === '') && (
                      <option value="">{field.placeholder ?? `Select ${field.label.toLowerCase()}`}</option>
                    )}
                    {optionsFor(field).map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <Input
                    id={field.name}
                    type={field.type === 'date' ? 'date' : field.type === 'number' ? 'number' : field.type}
                    step={field.type === 'number' ? (field.step ?? 'any') : undefined}
                    placeholder={field.placeholder}
                    value={String(value ?? '')}
                    onChange={(event) => setField(field.name, event.target.value)}
                  />
                )}
                {error ? <p className="text-xs text-destructive">{error}</p> : null}
                {!error && field.help ? (
                  <p className="text-xs text-muted-foreground">{field.help}</p>
                ) : null}
              </div>
            );
          })}
        </CardContent>
      </Card>

      <div className="flex justify-end gap-2">
        <Button asChild variant="outline" type="button">
          <Link href={backHref}>Cancel</Link>
        </Button>
        <Button type="submit" disabled={submitting}>
          {submitting ? <Save className="h-3.5 w-3.5" /> : null}
          {submitting ? 'Saving…' : (submitLabel ?? (id ? 'Save changes' : 'Create'))}
        </Button>
      </div>
    </form>
  );
}
