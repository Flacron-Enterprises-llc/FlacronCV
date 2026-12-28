'use client';

import { useParams } from 'next/navigation';
import { CareerOpportunityDetailRoute } from '@/components/career/CareerRoutes';

export default function Page() {
  const { opportunityId } = useParams<{ opportunityId: string }>();
  return <CareerOpportunityDetailRoute opportunityId={opportunityId} />;
}
