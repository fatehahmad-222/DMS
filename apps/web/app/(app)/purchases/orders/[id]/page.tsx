"use client";

import { useParams } from 'next/navigation';
import { PurchaseForm } from '@/components/purchase-form';

export default function PurchaseOrderPage() {
  const params = useParams<{ id: string }>();
  return <PurchaseForm kind="order" id={params?.id} />;
}
