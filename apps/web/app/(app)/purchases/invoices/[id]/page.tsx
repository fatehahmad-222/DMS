"use client";

import { useParams } from 'next/navigation';
import { PurchaseForm } from '@/components/purchase-form';

export default function PurchaseInvoicePage() {
  const params = useParams<{ id: string }>();
  return <PurchaseForm kind="invoice" id={params?.id} />;
}
