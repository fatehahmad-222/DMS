"use client";

import { useParams } from 'next/navigation';
import { PurchaseForm } from '@/components/purchase-form';

export default function GoodsReceiptPage() {
  const params = useParams<{ id: string }>();
  return <PurchaseForm kind="receipt" id={params?.id} />;
}
