import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/server-session';

export default async function HomePage() {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  redirect(user.isPlatformAdmin ? '/platform/tenants' : '/dashboard');
}
