import { NextResponse } from 'next/server';
import { Types } from 'mongoose';
import { auth } from '@/lib/auth';
import { connectDB } from '@/lib/mongodb';
import WorkoutLog from '@/models/WorkoutLog';
import { getRideCourse } from '@/lib/ride/courses';
import { rankFinishes } from '@/lib/ride/finish';

type Best = {
  _id: Types.ObjectId;
  name?: string;
  color?: number;
  seconds: number;
  mock: boolean;
  at?: Date;
};

/** Best finish per rider on a course: you, and anyone you've shared a group ride with. */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const course = getRideCourse(new URL(req.url).searchParams.get('courseId'));
  if (!course) {
    return NextResponse.json({ error: 'Unknown course' }, { status: 400 });
  }
  try {
    await connectDB();
    const me = new Types.ObjectId(session.user.id);
    const shared: string[] = await WorkoutLog.distinct('groupRideId', {
      userId: me,
      groupRideId: { $type: 'string' },
    });
    const friends: Types.ObjectId[] = shared.length
      ? await WorkoutLog.distinct('userId', { groupRideId: { $in: shared } })
      : [];
    const best = await WorkoutLog.aggregate<Best>([
      {
        $match: {
          userId: { $in: [me, ...friends] },
          courseId: course.id,
          courseFinishSeconds: { $gt: 0 },
        },
      },
      {
        $project: {
          userId: 1,
          riderName: 1,
          riderColor: 1,
          courseFinishSeconds: 1,
          loggedAt: 1,
          mock: { $eq: ['$rideSource', 'mock'] },
        },
      },
      // A real time always beats the same rider's mock one.
      { $sort: { mock: 1, courseFinishSeconds: 1 } },
      {
        $group: {
          _id: '$userId',
          name: { $first: '$riderName' },
          color: { $first: '$riderColor' },
          seconds: { $first: '$courseFinishSeconds' },
          mock: { $first: '$mock' },
          at: { $first: '$loggedAt' },
        },
      },
    ]);
    return NextResponse.json({
      courseId: course.id,
      rows: rankFinishes(best).map((r) => ({
        // No account ids or real names: only what riders chose to show.
        name: r.name || 'Rider',
        color: r.color ?? 0,
        seconds: r.seconds,
        mock: r.mock,
        rank: r.rank,
        you: r._id.equals(me),
        at: r.at ? new Date(r.at).toISOString() : null,
      })),
    });
  } catch (e) {
    console.error('Leaderboard GET error:', e);
    return NextResponse.json({ error: 'Failed to load leaderboard' }, { status: 500 });
  }
}
