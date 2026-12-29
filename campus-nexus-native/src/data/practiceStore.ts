import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import { Answers, earned, mergeAnswers } from './practice';

export type PracticeStore = {
  load: () => Promise<Answers>;
  /** Saves these answers on top of what is already stored and returns everything. */
  save: (fresh: Answers) => Promise<Answers>;
};

async function serverProgress(userId: string): Promise<Record<string, any>> {
  const { data, error } = await supabase.from('user_progress').select('progress_data').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return (data?.progress_data as Record<string, any>) ?? {};
}

/** A college student's progress is shared with the website, so it is read again before every write. */
export function studentPracticeStore(userId: string): PracticeStore {
  let queue: Promise<unknown> = Promise.resolve();
  const write = async (fresh: Answers) => {
    const stored = await serverProgress(userId);
    const answers = mergeAnswers(stored.answers ?? {}, fresh);
    const review = Number(stored.examReviewState?.points ?? stored.exam_review_points ?? 0) || 0;
    const all = Object.values(answers).filter(a => a?.answered);
    const correct = all.filter(a => a.correct).length;
    const points = earned(answers);
    const now = new Date().toISOString();
    const { error } = await supabase.from('user_progress').upsert({
      user_id: userId, updated_at: now,
      progress_data: {
        ...stored, answers, lastSaved: now,
        stats: {
          totalAnswered: all.length, correctAnswers: correct, points, examReviewPoints: review, totalNurseIQPoints: points + review,
          accuracy: all.length ? Math.round((correct / all.length) * 100) : 0,
        },
      },
    }, { onConflict: 'user_id' });
    if (error) throw error;
    // The dashboard reads the totals from the profile, which the website updates the same way.
    const { data: profile } = await supabase.from('consolidated_user_profiles_table')
      .select('login_count,gamification_points').eq('user_id', userId).maybeSingle();
    if (profile) {
      const { error: failed } = await supabase.from('consolidated_user_profiles_table').update({
        nurseiq_points: points + review,
        total_points: (profile.login_count || 0) * 10 + (profile.gamification_points || 0) + points + review,
        updated_at: now,
      }).eq('user_id', userId);
      if (failed) throw failed;
    }
    return answers;
  };
  return {
    load: async () => (await serverProgress(userId)).answers ?? {},
    save: fresh => {
      const next = queue.then(() => write(fresh));
      queue = next.catch(() => undefined);
      return next;
    },
  };
}

/** NurseIQ learners have no college record, so their progress stays on this phone. */
export function phonePracticeStore(userId: string): PracticeStore {
  // Outside the cache prefix, so signing out keeps it.
  const key = `cn.practice.${userId}`;
  const load = async (): Promise<Answers> => JSON.parse((await AsyncStorage.getItem(key)) || '{}');
  return {
    load,
    save: async fresh => {
      const answers = mergeAnswers(await load(), fresh);
      await AsyncStorage.setItem(key, JSON.stringify(answers));
      return answers;
    },
  };
}
