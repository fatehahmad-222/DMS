"use client";

import { useParams } from 'next/navigation';
import { SalesInvoiceForm } from '@/components/sales-invoice-form';

export default function EditInvoicePage() {
  const params = useParams<{ id: string }>();
  return <SalesInvoiceForm id={params?.id} />;
}
