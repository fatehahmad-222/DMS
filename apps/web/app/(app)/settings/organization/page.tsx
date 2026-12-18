"use client";

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
} from '@dms/ui';
import { Save } from 'lucide-react';
import { apiFetch } from '@/lib/api';

interface Organization {
  code: string;
  name: string;
  legalName: string;
  ntn: string;
  strn: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  country: string;
  currency: string;
  timezone: string;
  status: string;
}

const editableFields: Array<{ key: keyof Organization; label: string; type?: string }> = [
  { key: 'name', label: 'Organization name' },
  { key: 'legalName', label: 'Legal name' },
  { key: 'ntn', label: 'NTN' },
  { key: 'strn', label: 'STRN' },
  { key: 'email', label: 'Email', type: 'email' },
  { key: 'phone', label: 'Phone' },
  { key: 'address', label: 'Address' },
  { key: 'city', label: 'City' },
  { key: 'currency', label: 'Currency' },
  { key: 'timezone', label: 'Timezone' },
];

export default function OrganizationPage() {
  const [org, setOrg] = useState<Organization | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/settings/organization', { credentials: 'same-origin', cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) throw new Error('failed');
        return (await res.json()) as { data: Organization };
      })
      .then((result) => {
        if (active) setOrg(result.data);
      })
      .catch(() => {
        if (active) setError('Could not load organization details.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!org) return;
    setSaving(true);
    try {
      const updated = await apiFetch<Organization>('/api/settings/organization', {
        method: 'PATCH',
        body: JSON.stringify(org),
      });
      setOrg(updated);
      toast.success('Organization updated');
    } catch (e: any) {
      toast.error(e?.message ?? 'Could not save organization');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <p className="py-20 text-center text-sm text-muted-foreground">Loading…</p>;
  if (error || !org) return <p className="py-20 text-center text-sm text-destructive">{error ?? 'Organization not found.'}</p>;

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">Organization</h2>
          <p className="text-sm text-muted-foreground">Manage your organization profile.</p>
        </div>
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <span className="font-mono text-xs">{org.code}</span>
          <Badge variant={org.status === 'active' ? 'success' : 'warning'}>{org.status}</Badge>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Organization details</CardTitle>
          <CardDescription>These details appear on documents and reports.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {editableFields.map((field) => (
            <div key={field.key}>
              <Label htmlFor={field.key}>{field.label}</Label>
              <Input
                id={field.key}
                type={field.type ?? 'text'}
                value={String(org[field.key] ?? '')}
                onChange={(event) => setOrg({ ...org, [field.key]: event.target.value })}
              />
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" disabled={saving}>
          <Save className="h-3.5 w-3.5" />
          {saving ? 'Saving…' : 'Save changes'}
        </Button>
      </div>
    </form>
  );
}
