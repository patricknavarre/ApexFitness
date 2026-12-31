import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { auth } from '@/lib/auth';
import { afterAuthPath, withRoom } from '@/lib/ride/room-code';

export const metadata: Metadata = {
  title: 'Join my group ride · APEX',
  description: 'You’re invited to a virtual group ride. Sign up and meet in the lobby.',
};

/** Public invite link. Members go to the lobby; everyone else signs up first. */
export default async function RideInvitePage({
  params,
}: {
  params: { code: string };
}) {
  const session = await auth();
  redirect(
    session?.user
      ? afterAuthPath(params.code)
      : withRoom('/auth/signup', params.code)
  );
}
